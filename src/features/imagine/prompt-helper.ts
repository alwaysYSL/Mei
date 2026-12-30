import { streamChat } from "../../core/api/client";
import { buildChatBody, type WireMessage } from "../../core/api/request-builder";
import { db } from "../../core/db/db";
import { getSettings } from "../../core/db/repositories/settings";
import type { ImagineOptions, Model } from "../../core/db/types";
import { readApiKey } from "../../core/platform/secrets";
import { useLive } from "../../stores/live";
import type { Family } from "./models";

// Bantu prompt (docs/BLUEPRINT.md 15.W): model chat Mei menulis prompt Inggris untuk model gambar
// atau video dari permintaan dalam bahasa apa saja. Hanya teks; Mei tidak membuat gambar di sini.

export interface HelperContext {
  family: Family;
  options: ImagineOptions;
  refCount: number;
  /** Aksi lanjutan, misalnya perpanjang video. */
  action?: "create" | "animate" | "edit" | "extend";
}

export function helperSystemPrompt(c: HelperContext): string {
  const f = c.family;
  const o = c.options;
  const lines = [
    "You write prompts for an AI image/video generator. The user describes what they want in any language (often Indonesian).",
    "Reply with ONLY the final prompt in English: no title, no quotes, no explanation, no markdown.",
    "Keep every detail the user asked for and do not water it down, soften, or censor it. Add useful visual detail: subject, setting, composition, lighting, style, mood.",
    `Target model: ${f.name} (${f.kind}). Keep the prompt under ${Math.min(f.maxPrompt, 2500)} characters; 40–120 words is usually best.`,
  ];
  if (o.aspectRatio) lines.push(`Aspect ratio: ${o.aspectRatio}.`);
  if (f.kind === "video") {
    lines.push(`Video length: ${o.duration ?? 6} seconds. Describe motion over time, camera movement, and pacing that fits this length.`);
    if (f.id === "grok-video-15" ? o.audio !== false : f.id === "grok-video") lines.push("The video has generated audio: describe sounds, and write any spoken dialogue in quotes with who says it.");
  }
  if (c.refCount > 0) lines.push(`The user attached ${c.refCount} reference image(s). Refer to them as @image1, @image2, … in the prompt where relevant, followed by a space.`);
  if (c.action === "edit") lines.push("This is an edit of an existing image: describe the change to make and what must stay the same.");
  if (c.action === "animate") lines.push("This animates an existing image: describe the motion and camera, not the image content in detail.");
  if (c.action === "extend") lines.push("This continues an existing video: describe what happens next.");
  if (f.kind === "image") lines.push("Put any text that must appear in the image in quotes.");
  lines.push("If the user replies with a change request, rewrite the whole prompt with the change applied.");
  return lines.join("\n");
}

export interface HelperTurn {
  role: "user" | "assistant";
  content: string;
}

export async function helperModel(): Promise<{ model: Model; name: string } | null> {
  const s = await getSettings();
  const ref = s.imagineHelperModel ?? s.defaultModelRef;
  const model = ref ? await db.models.get(ref) : undefined;
  if (!model) return null;
  return { model, name: model.name };
}

/** Mengalirkan prompt baru. `turns` berisi riwayat di sheet; giliran terakhir adalah permintaan pengguna. */
export async function* writePrompt(ctx: HelperContext, turns: HelperTurn[], signal: AbortSignal): AsyncGenerator<string> {
  const picked = await helperModel();
  if (!picked) throw new Error("Pilih model chat dulu untuk Bantu prompt.");
  const { model } = picked;
  const provider = await db.providers.get(model.providerId);
  if (!provider || !provider.enabled || !model.available) throw new Error("Model untuk Bantu prompt tidak tersedia. Pilih model lain.");
  const key = await readApiKey(provider.id);
  if (key.status !== "ok") throw new Error(`API key ${provider.name} belum diisi.`);

  const lowest = ["none", "minimal", "low"].find((l) => model.reasoningLevels.includes(l));
  const messages: WireMessage[] = [{ role: "system", content: helperSystemPrompt(ctx) }, ...turns.map((t) => ({ role: t.role, content: t.content }))];
  const body = buildChatBody({
    modelId: model.modelId,
    messages,
    params: { reasoningEffort: lowest },
    providerOptions: provider.options,
    rejectedParams: model.overrides.rejectedParams,
  });
  for await (const ev of streamChat({ baseUrl: provider.baseUrl, apiKey: key.value, body, signal, onRate: (r) => useLive.getState().setRate(model.id, r) })) {
    if (ev.type === "text") yield ev.text;
  }
}

/** Merapikan balasan: tanpa tanda kutip pembuka/penutup atau blok kode. */
export function cleanPrompt(raw: string): string {
  let t = raw.trim();
  t = t.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "").trim();
  t = t.replace(/^(prompt|english prompt)\s*:\s*/i, "");
  if (/^["“].*["”]$/s.test(t)) t = t.slice(1, -1).trim();
  return t;
}
