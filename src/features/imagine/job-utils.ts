import { useEffect, useState } from "react";
import type { ImagineJob } from "../../core/db/types";
import type { DraftRef } from "./draft";
import type { BuildRefs } from "./models";
import type { RefInput } from "./runner";

// Bantuan bersama untuk layar Imagine.

export const RUNNING = new Set(["uploading", "waiting", "queuing", "generating", "saving"]);

/** Detik berjalan sejak `from`, diperbarui tiap detik selama `on`. */
export function useElapsed(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

export function fmtElapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function stateLabel(j: ImagineJob, now: number): string {
  const what = j.kind === "video" ? "video" : "gambar";
  switch (j.state) {
    case "uploading":
      return "Mengunggah gambar…";
    case "waiting":
    case "queuing":
      return `Antre · ${fmtElapsed(now - j.createdAt)}`;
    case "generating":
      return `Membuat ${what} · ${fmtElapsed(now - j.createdAt)}`;
    case "saving":
      return "Menyimpan ke HP…";
    default:
      return "";
  }
}

export function ratioOf(j: ImagineJob): number {
  const r = j.options.aspectRatio;
  if (!r || r === "auto") return j.kind === "video" ? 9 / 16 : 1;
  const [a, b] = r.split(":").map(Number);
  return a && b ? a / b : 1;
}


/** Referensi untuk model: gambar Grok dipakai lewat task_id hanya jika modelnya mendukung dan hanya ada satu. */
export function refInputs(refs: DraftRef[], taskRef: boolean): RefInput[] {
  const useTask = taskRef && refs.length === 1 && !!refs[0].task;
  return refs.map((r) => (useTask ? { task: r.task } : r.blob ? { blob: r.blob } : { url: r.url, src: r.preview }));
}

export function probeRefs(refs: RefInput[], first: boolean, last: boolean): BuildRefs {
  const task = refs.find((r) => r.task)?.task ?? null;
  return { urls: refs.filter((r) => !r.task).map(() => "https://probe.invalid/x.jpg"), task, firstFrame: first ? "https://probe.invalid/f.jpg" : null, lastFrame: last ? "https://probe.invalid/l.jpg" : null };
}

