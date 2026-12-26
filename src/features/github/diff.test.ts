import { describe, expect, it } from "vitest";
import { diffText, merge3 } from "./diff";

describe("diffText", () => {
  it("menghitung baris tambah dan hapus", () => {
    const d = diffText("a\nb\nc\n", "a\nB\nc\nd\n");
    expect(d.add).toBe(2);
    expect(d.del).toBe(1);
    expect(d.hunks[0].del).toEqual(["b"]);
  });
});

describe("merge3", () => {
  const base = "satu\ndua\ntiga\nempat\nlima\nenam\n";

  it("menggabungkan perubahan di baris yang berbeda", () => {
    const ours = "SATU\ndua\ntiga\nempat\nlima\nenam\n";
    const theirs = "satu\ndua\ntiga\nempat\nlima\nENAM\n";
    expect(merge3(base, ours, theirs)).toBe("SATU\ndua\ntiga\nempat\nlima\nENAM\n");
  });

  it("menolak perubahan di baris yang sama atau bersebelahan", () => {
    expect(merge3(base, "satu\nDUA\ntiga\nempat\nlima\nenam\n", "satu\nDua!\ntiga\nempat\nlima\nenam\n")).toBeNull();
    expect(merge3(base, "satu\nDUA\ntiga\nempat\nlima\nenam\n", "satu\ndua\nTIGA\nempat\nlima\nenam\n")).toBeNull();
  });

  it("menerima perubahan yang sama di kedua sisi", () => {
    const both = "satu\nDUA\ntiga\nempat\nlima\nenam\n";
    expect(merge3(base, both, both)).toBe(both);
  });

  it("mempertahankan CRLF dari versi terbaru dan baris akhir", () => {
    const b = "a\r\nb\r\nc\r\nd\r\n";
    expect(merge3(b, "A\r\nb\r\nc\r\nd\r\n", "a\r\nb\r\nc\r\nD\r\n")).toBe("A\r\nb\r\nc\r\nD\r\n");
    expect(merge3("a\nb\nc\nd", "A\nb\nc\nd", "a\nb\nc\nD")).toBe("A\nb\nc\nD");
  });

  it("menggabungkan sisipan yang berjauhan", () => {
    expect(merge3(base, `baru\n${base}`, `${base}akhir\n`)).toBe(`baru\n${base}akhir\n`);
  });
});
