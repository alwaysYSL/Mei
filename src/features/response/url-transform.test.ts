import { describe, expect, it } from "vitest";
import type { Element } from "hast";
import { urlTransform } from "./url-transform";

const node = {} as Element;

describe("urlTransform", () => {
  it("link: http, https, mailto, anchor diizinkan", () => {
    for (const u of ["https://id.wikipedia.org/wiki/Borobudur", "http://example.com", "mailto:a@b.c", "#bagian"]) {
      expect(urlTransform(u, "href", node)).toBe(u);
    }
  });

  it("link berbahaya ditolak", () => {
    for (const u of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,<script>", "file:///etc/passwd", "intent://x"]) {
      expect(urlTransform(u, "href", node)).toBeNull();
    }
  });

  it("gambar hanya https", () => {
    expect(urlTransform("https://upload.wikimedia.org/a.jpg", "src", node)).toBe("https://upload.wikimedia.org/a.jpg");
    expect(urlTransform("http://example.com/a.jpg", "src", node)).toBeNull();
    expect(urlTransform("data:image/png;base64,xx", "src", node)).toBeNull();
  });
});
