import { describe, expect, it } from "vitest";
import { parseArgs } from "./registry";

describe("parseArgs", () => {
  it("membaca objek JSON dan argumen kosong", () => {
    expect(parseArgs('{"path":"a"}')).toEqual({ args: { path: "a" } });
    expect(parseArgs("")).toEqual({ args: {} });
  });

  it("melaporkan JSON rusak alih-alih menjalankan alat dengan {}", () => {
    expect(parseArgs('{"path": "a", "content": "abc').error).toMatch(/not valid JSON/);
    expect(parseArgs('{"path": "a", "content": "abc', true).error).toMatch(/cut off/);
    expect(parseArgs("[1,2]").error).toMatch(/JSON object/);
  });
});
