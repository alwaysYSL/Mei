import { describe, expect, it } from "vitest";
import { isTrustedImage } from "./trusted-images";

describe("isTrustedImage", () => {
  it("Wikimedia dimuat otomatis", () => {
    expect(isTrustedImage("https://upload.wikimedia.org/wikipedia/commons/a.jpg")).toBe(true);
  });

  it("domain lain dan domain tiruan tidak", () => {
    expect(isTrustedImage("https://attacker.example/?q=rahasia")).toBe(false);
    expect(isTrustedImage("https://upload.wikimedia.org.evil.com/a.jpg")).toBe(false);
    expect(isTrustedImage("https://evilupload.wikimedia.org.com/a.jpg")).toBe(false);
    expect(isTrustedImage("http://upload.wikimedia.org/a.jpg")).toBe(false);
  });
});
