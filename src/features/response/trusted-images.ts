// Domain gambar yang dimuat otomatis (docs/BLUEPRINT.md 4.C, 11). Gambar dari domain lain
// menunggu ketukan pengguna, karena URL yang ditulis model bisa membawa isi chat ke server lain.

const TRUSTED = ["upload.wikimedia.org", "thumb.wikimedia.org", "commons.wikimedia.org"];

export function isTrustedImage(src: string): boolean {
  try {
    const u = new URL(src);
    if (u.protocol !== "https:") return false;
    return TRUSTED.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}
