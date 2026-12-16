import type { UrlTransform } from "streamdown/core";

/** Link: http, https, mailto, anchor. Gambar: hanya https (docs/BLUEPRINT.md 4.C, 9.B). */
export const urlTransform: UrlTransform = (url, key) => {
  const u = url.trim();
  if (key === "src") return /^https:\/\//i.test(u) ? u : null;
  if (/^(https?:|mailto:)/i.test(u) || u.startsWith("#")) return u;
  return null;
};
