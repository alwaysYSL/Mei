import { describe, expect, it } from "vitest";
import { parseLeakedCalls } from "./leaked-calls";

const known = new Set(["gh_read", "gh_write"]);

describe("parseLeakedCalls", () => {
  it("mengenali <tool_call> JSON", () => {
    const r = parseLeakedCalls('Saya baca dulu.\n<tool_call>{"name": "gh_read", "arguments": {"path": "a.ts"}}</tool_call>\nIsinya ...', known);
    expect(r?.calls[0].name).toBe("gh_read");
    expect(JSON.parse(r!.calls[0].arguments)).toEqual({ path: "a.ts" });
    expect(r?.before).toBe("Saya baca dulu.\n");
  });

  it("mengenali <invoke> dan <function=>", () => {
    expect(parseLeakedCalls('<invoke name="gh_read"><parameter name="path">b.ts</parameter></invoke>', known)?.calls[0].name).toBe("gh_read");
    expect(parseLeakedCalls("<function=gh_read><parameter=path>c.ts</parameter></function>", known)?.calls[0].name).toBe("gh_read");
  });

  it("mengabaikan contoh di blok kode dan inline code", () => {
    expect(parseLeakedCalls('Contoh:\n```\n<invoke name="gh_read"><parameter name="path">x</parameter></invoke>\n```', known)).toBeNull();
    expect(parseLeakedCalls('Formatnya `<invoke name="gh_read">` lalu parameter.', known)).toBeNull();
  });

  it("tetap menjalankan panggilan yang isinya berisi backtick", () => {
    const r = parseLeakedCalls("<function=gh_write><parameter=path>README.md</parameter><parameter=content>Pakai `npm test` dulu.</parameter></function>", known);
    expect(r?.calls[0].name).toBe("gh_write");
    expect(JSON.parse(r!.calls[0].arguments).content).toBe("Pakai `npm test` dulu.");
  });

  it("mengabaikan alat yang tidak dikenal", () => {
    expect(parseLeakedCalls('<invoke name="rm_rf"></invoke>', known)).toBeNull();
  });
});
