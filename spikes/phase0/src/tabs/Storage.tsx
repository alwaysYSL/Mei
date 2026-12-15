import { useEffect, useState } from "react";
import { secure } from "../lib/platform";
import { record } from "../lib/report";
import { Button, Json, Section } from "../ui";

// Evaluasi plugin secure storage (blueprint 11.A).

export const MARKER_KEY = "phase0:marker";

export function StorageTab() {
  const [marker, setMarker] = useState<unknown>(null);
  const [result, setResult] = useState<unknown>(null);

  const readMarker = async () => {
    const out = await secure.get(MARKER_KEY);
    setMarker(out.ok ? JSON.parse(out.value ?? "null") : { belum_ada: out.error });
    return out;
  };

  useEffect(() => {
    void readMarker();
  }, []);

  const writeMarker = async () => {
    const value = { build: __BUILD__, writtenAt: new Date().toISOString() };
    const out = await secure.set(MARKER_KEY, JSON.stringify(value));
    record("secure-storage", "tulis marker", { ...out, value });
    setResult(out);
    await readMarker();
  };

  const lengths = async () => {
    const rows = [];
    for (const n of [64, 200, 245, 300, 1000, 4000]) {
      const value = "k".repeat(n);
      const set = await secure.set(`phase0:len-${n}`, value);
      const get = await secure.get(`phase0:len-${n}`);
      rows.push({ length: n, set: set.ok, setError: set.error, roundTrip: get.value === value, getError: get.error, ms: set.ms + get.ms });
      await secure.remove(`phase0:len-${n}`);
    }
    record("secure-storage", "uji panjang nilai", rows);
    setResult(rows);
  };

  const listKeys = async () => {
    const out = await secure.keys();
    record("secure-storage", "daftar key", out);
    setResult(out);
  };

  const removeMarker = async () => {
    const out = await secure.remove(MARKER_KEY);
    record("secure-storage", "hapus marker", out);
    setResult(out);
    await readMarker();
  };

  return (
    <div className="space-y-3">
      <Section
        title="Marker untuk uji update"
        hint="Tulis marker di build ini. Setelah memasang build berikutnya sebagai update (tanpa uninstall), buka tab ini lagi. Jika marker masih menunjukkan build lama, secure storage selamat dari update."
      >
        <Json value={{ build_sekarang: __BUILD__, marker }} />
        <div className="flex flex-wrap gap-2">
          <Button onClick={writeMarker}>Tulis marker</Button>
          <Button onClick={removeMarker}>Hapus marker</Button>
        </div>
      </Section>
      <Section title="Batas panjang nilai" hint="Plugin ini memakai RSA 2048. Diperkirakan nilai di atas ±245 byte gagal. API key biasanya jauh lebih pendek.">
        <div className="flex flex-wrap gap-2">
          <Button onClick={lengths}>Uji panjang</Button>
          <Button onClick={listKeys}>Daftar key</Button>
        </div>
      </Section>
      <Json value={result} />
    </div>
  );
}
