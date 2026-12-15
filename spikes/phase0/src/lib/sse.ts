// Parser Server-Sent Events minimal untuk fetch() + ReadableStream.
// Menangani event yang terpotong di beberapa chunk jaringan, baris komentar,
// dan event dengan beberapa baris `data:`.

export interface SseStats {
  comments: number;
  rawLines: string[];
}

export async function* readSse(
  body: ReadableStream<Uint8Array>,
  stats: SseStats,
  maxRawLines = 40,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let dataLines: string[] = [];

  const takeLine = (line: string): string | null => {
    if (stats.rawLines.length < maxRawLines) stats.rawLines.push(line.slice(0, 300));
    if (line === "") {
      if (dataLines.length === 0) return null;
      const data = dataLines.join("\n");
      dataLines = [];
      return data;
    }
    if (line.startsWith(":")) {
      stats.comments++;
      return null;
    }
    const idx = line.indexOf(":");
    const field = idx === -1 ? line : line.slice(0, idx);
    let value = idx === -1 ? "" : line.slice(idx + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") dataLines.push(value);
    return null;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.search(/\r?\n/)) !== -1) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + (buffer[nl] === "\r" ? 2 : 1));
        const data = takeLine(line);
        if (data !== null) yield data;
      }
    }
    buffer += decoder.decode();
    if (buffer) {
      const data = takeLine(buffer);
      if (data !== null) yield data;
    }
    const last = takeLine("");
    if (last !== null) yield last;
  } finally {
    reader.releaseLock();
  }
}
