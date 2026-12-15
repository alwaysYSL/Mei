import { describe, expect, it } from "vitest";
import { readSse } from "./sse";

function stream(chunks: string[]) {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const x of chunks) c.enqueue(enc.encode(x));
      c.close();
    },
  });
}

async function collect(chunks: string[]) {
  const out: string[] = [];
  for await (const d of readSse(stream(chunks))) out.push(d);
  return out;
}

describe("readSse", () => {
  it("menggabungkan event yang terpotong di beberapa chunk", async () => {
    expect(await collect(['data: {"a":', "1}\n", "\n"])).toEqual(['{"a":1}']);
  });

  it("menangani \\r\\n, komentar, dan event multi-baris", async () => {
    expect(await collect([": keep-alive\r\n\r\ndata: baris1\r\ndata: baris2\r\n\r\n"])).toEqual(["baris1\nbaris2"]);
  });

  it("mengenali [DONE] dan event terakhir tanpa baris kosong", async () => {
    expect(await collect(["data: x\n\ndata: [DONE]\n\ndata: ekor"])).toEqual(["x", "[DONE]", "ekor"]);
  });

  it("mengabaikan field selain data", async () => {
    expect(await collect(["event: ping\nid: 3\ndata: isi\n\n"])).toEqual(["isi"]);
  });
});
