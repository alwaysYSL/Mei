import type { MeiState } from "../../components/ui/MeiMark";
import type { Message } from "../../core/db/types";

/** Fase tanda Mei untuk satu pesan assistant (docs/DESIGN.md 9). */
export function markStateFor(m: Pick<Message, "status">, hasText: boolean): MeiState {
  switch (m.status) {
    case "streaming":
      return hasText ? "streaming" : "thinking";
    case "queued":
      return "waiting";
    case "error":
    case "interrupted":
      return "error";
    default:
      return "static";
  }
}
