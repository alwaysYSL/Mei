import type { WireTool } from "../../core/api/request-builder";
import type { Approval, PlanStep, ToolStep, UndoOp } from "../../core/db/types";
import { approvalKey, awaitDecision, isAlwaysAllowed } from "../phone/approval";
import { logAction } from "../phone/trash";
import type { PreparedAction, ToolContext, ToolOutcome } from "./registry";
import { runTool, stepTitle } from "./registry";

// Kartu rencana (docs/BLUEPRINT.md 15.N; mockup v1.5 nomor 1 dan 2). Beberapa aksi persetujuan dalam
// satu kartu: langkah disiapkan untuk ditampilkan, lalu setelah disetujui setiap langkah disiapkan
// ulang dan dijalankan berurutan (agar langkah yang bergantung pada langkah sebelumnya memakai
// keadaan terbaru). Jika satu langkah gagal, sisanya tidak dijalankan. Satu Urungkan membalik semua.

export const PLAN_TOOLS = new Set(["propose_plan"]);

/** Aksi yang boleh menjadi langkah rencana: semua alat yang memakai kartu persetujuan. */
const STEP_TOOLS = new Set([
  "move_files",
  "copy_files",
  "rename_file",
  "rename_files",
  "create_folder",
  "delete_files",
  "restore_from_trash",
  "write_file",
  "edit_file",
  "save_page",
  "add_event",
  "update_event",
  "delete_event",
  "delete_events",
  "update_events",
  "set_reminder",
  "cancel_reminder",
  "add_contact",
  "update_contact",
]);

export function planToolDefinitions(available: string[]): WireTool[] {
  const allowed = available.filter((n) => STEP_TOOLS.has(n));
  if (allowed.length < 1) return [];
  return [
    {
      type: "function",
      function: {
        name: "propose_plan",
        description:
          "Ask approval for several actions at once as one plan card (e.g. create a folder, move photos, delete duplicates; or add an event, set a reminder, and write a note). Steps run in order after the user approves; if one fails, the rest are not run. Use for tasks with 2 or more changing steps instead of separate approval cards.",
        parameters: {
          type: "object",
          properties: {
            title: { type: "string", description: 'Short plan name, e.g. "Rapikan foto liburan Bali".' },
            steps: {
              type: "array",
              minItems: 2,
              maxItems: 8,
              items: {
                type: "object",
                properties: {
                  tool: { type: "string", enum: allowed },
                  args: { type: "object", description: "Arguments for that tool, exactly as you would call it." },
                },
                required: ["tool", "args"],
              },
            },
          },
          required: ["steps"],
        },
      },
    },
  ];
}

export const PLAN_GUIDE = `- Multi-step changes: when a request needs 2 or more changing actions,
  use propose_plan with all steps instead of calling the tools one by
  one, so the user approves once. Later steps may use paths created by
  earlier steps (e.g. move into a folder created in step 1).`;

/** Judul langkah yang belum bisa disiapkan, misalnya "Mengganti nama 2 file". */
function fallbackTitle(tool: string, args: Record<string, unknown>): string {
  const { verb, object } = stepTitle({ name: tool, args });
  return object ? `${verb} ${object}` : verb;
}

interface Prepared {
  ok?: PreparedAction;
  error?: string;
}

async function prepare(tool: string, args: Record<string, unknown>, ctx: ToolContext, n: number): Promise<Prepared> {
  if (!STEP_TOOLS.has(tool)) return { error: `${tool} cannot be a plan step.` };
  let got: PreparedAction | undefined;
  const tmp: ToolStep = { id: `${ctx.step?.id ?? "plan"}-p${n}`, name: tool, args, status: "running", summary: "", startedAt: Date.now() };
  const out = await runTool(tool, args, { ...ctx, step: tmp, save: undefined, prepare: (p) => (got = p) });
  if (got) return { ok: got };
  return { error: out.content.replace(/^Error:\s*/, "") };
}

export async function runPlanTool(_name: string, a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const raw = Array.isArray(a.steps) ? (a.steps as { tool?: unknown; args?: unknown }[]).slice(0, 8) : [];
  const steps = raw.map((s) => ({ tool: String(s.tool ?? ""), args: (s.args && typeof s.args === "object" ? s.args : {}) as Record<string, unknown> }));
  if (steps.length < 1) return { content: "Error: a plan needs steps.", step: { status: "error", summary: "Kosong", error: "Kosong" } };

  // Tampilan awal: setiap langkah disiapkan sekali.
  const planSteps: PlanStep[] = [];
  for (const [i, s] of steps.entries()) {
    const p = await prepare(s.tool, s.args, ctx, i);
    if (!STEP_TOOLS.has(s.tool)) return { content: `Error: ${s.tool} cannot be a plan step. Allowed: ${[...STEP_TOOLS].join(", ")}.`, step: { status: "error", summary: "Langkah tidak valid", error: s.tool } };
    const b = p.ok?.base;
    planSteps.push({
      id: String(i),
      tool: s.tool,
      title: b?.title ?? fallbackTitle(s.tool, s.args),
      subtitle: b ? (b.summary?.length ? b.summary.map((r) => r.value).join(" · ") : b.subtitle) : undefined,
      items: b && b.items.length > 1 ? b.items : undefined,
      note: p.error,
      status: "pending",
    });
  }

  const step = ctx.step!;
  const title = String(a.title ?? "").trim();
  const auto = isAlwaysAllowed(ctx.conversationId!);
  const approval: Approval = {
    kind: "plan",
    op: "plan",
    title: `${title ? `${title} · ` : "Rencana · "}${planSteps.length} langkah`,
    subtitle: "Dijalankan berurutan. Berhenti jika ada langkah yang gagal.",
    items: planSteps.map((s) => ({ id: s.id, label: s.title, checked: true })),
    steps: planSteps,
    status: auto ? "auto" : "pending",
  };
  step.approval = approval;
  await ctx.save?.();

  let chosen = new Set(planSteps.map((s) => s.id));
  if (!auto) {
    try {
      const d = await awaitDecision(approvalKey(ctx.messageId!, step.id), ctx.signal);
      if (!d.approved) {
        approval.status = "rejected";
        approval.reason = d.reason;
        return {
          content: `The user rejected the whole plan. Nothing was changed.${d.reason ? ` Reason: "${d.reason}".` : ""} Do not retry unless asked.`,
          step: { status: "done", summary: "Ditolak" },
        };
      }
      chosen = new Set(d.ids);
      approval.status = "approved";
    } catch (e) {
      approval.status = "rejected";
      approval.result = "Dihentikan";
      throw e;
    }
  }

  const undo: UndoOp[] = [];
  const details: string[] = [];
  const report: string[] = [];
  let stoppedAt: number | null = null;
  let lastSave = 0;
  const saveSoon = async (force = false) => {
    if (!force && Date.now() - lastSave < 300) return;
    lastSave = Date.now();
    await ctx.save?.();
  };

  for (const [i, s] of planSteps.entries()) {
    if (stoppedAt !== null || !chosen.has(s.id)) {
      s.status = "skipped";
      report.push(`${i + 1}. ${s.title}: ${stoppedAt !== null ? "not run (an earlier step failed)" : "skipped by the user"}`);
      continue;
    }
    if (ctx.signal.aborted) throw new DOMException("Dihentikan", "AbortError");
    s.status = "running";
    s.progress = undefined;
    await saveSoon(true);
    // Disiapkan ulang dengan keadaan sekarang (misalnya folder dari langkah sebelumnya sudah ada).
    const p = await prepare(steps[i].tool, steps[i].args, ctx, i);
    if (!p.ok) {
      s.status = "failed";
      s.error = p.error;
      stoppedAt = i;
      report.push(`${i + 1}. ${s.title}: FAILED: ${p.error}`);
      continue;
    }
    const ids = new Set(p.ok.base.items.filter((it) => it.checked !== false && !it.clash).map((it) => it.id));
    try {
      const r = await p.ok.exec(ids, (done, total) => {
        s.progress = `${done}/${total}`;
        void saveSoon();
      });
      undo.push(...r.undo);
      details.push(...r.details);
      s.result = r.result;
      s.progress = undefined;
      if (r.failed.length) {
        s.status = "failed";
        s.error = `${r.failed.length} gagal: ${r.failed[0]}`;
        stoppedAt = i;
        report.push(`${i + 1}. ${s.title}: partly done (${r.result}); failed:\n${r.failed.map((f) => `   - ${f}`).join("\n")}`);
      } else {
        s.status = "done";
        report.push(`${i + 1}. ${s.title}: ${r.text}`);
      }
    } catch (e) {
      s.status = "failed";
      s.error = String((e as Error)?.message ?? e);
      stoppedAt = i;
      report.push(`${i + 1}. ${s.title}: FAILED: ${s.error}`);
    }
    await saveSoon(true);
  }

  const doneCount = planSteps.filter((s) => s.status === "done").length;
  approval.result = stoppedAt !== null ? `Berhenti di langkah ${stoppedAt + 1}` : `Rencana selesai · ${doneCount} langkah`;
  approval.undo = undo;
  approval.failed = stoppedAt !== null ? [planSteps[stoppedAt].error ?? "Gagal"] : [];
  if (undo.length) approval.actionId = await logAction({ conversationId: ctx.conversationId ?? null, summary: `${title || "Rencana"}: ${approval.result}`, details });
  return {
    content: `Plan ${stoppedAt !== null ? `stopped at step ${stoppedAt + 1}` : "finished"}:\n${report.join("\n")}${stoppedAt !== null ? "\nExplain what failed and offer a fix." : ""}`,
    step: { status: stoppedAt !== null && !doneCount ? "error" : "done", summary: approval.result },
  };
}
