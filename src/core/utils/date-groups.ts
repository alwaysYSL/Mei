// Pengelompokan riwayat chat di sidebar (docs/BLUEPRINT.md 5).

export type DateGroup = "Hari ini" | "Kemarin" | "7 hari terakhir" | "Lebih lama";

export const GROUP_ORDER: DateGroup[] = ["Hari ini", "Kemarin", "7 hari terakhir", "Lebih lama"];

export function dateGroup(ts: number, now = new Date()): DateGroup {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  if (ts >= startOfToday) return "Hari ini";
  if (ts >= startOfToday - day) return "Kemarin";
  if (ts >= startOfToday - 7 * day) return "7 hari terakhir";
  return "Lebih lama";
}
