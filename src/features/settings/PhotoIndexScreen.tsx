import { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { Phone, type PhotoIndexStatus } from "../../core/platform/phone";
import { useUi } from "../../stores/ui";
import { fmtBytes } from "../phone/format";
import { useAccess } from "../phone/useAccess";
import { exportIndexes, importIndexes } from "../phone/index-transfer";

// Pengaturan → Alat → Indeks foto (docs/BLUEPRINT.md 15.O): teks dan label objek di foto, dibaca di HP
// lewat Google Play Services saat HP diisi daya.

function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} jam lalu` : `${Math.round(h / 24)} hari lalu`;
}

export function PhotoIndexScreen() {
  const settings = useSettings();
  const { access } = useAccess();
  const showToast = useUi((s) => s.showToast);
  const [status, setStatus] = useState<PhotoIndexStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [transfer, setTransfer] = useState<"" | "export" | "import">("");

  const doExport = async () => {
    setTransfer("export");
    try {
      const r = await exportIndexes();
      if (r.saved) showToast(`Diekspor: ${r.photos.toLocaleString("id-ID")} foto, ${r.files.toLocaleString("id-ID")} file`);
    } catch (e) {
      showToast(`Gagal mengekspor: ${String((e as Error)?.message ?? e)}`);
    } finally {
      setTransfer("");
    }
  };
  const doImport = async () => {
    setTransfer("import");
    try {
      const r = await importIndexes();
      if (!r.cancelled) showToast(`Diimpor: ${r.photos.toLocaleString("id-ID")} foto, ${r.files.toLocaleString("id-ID")} file`);
    } catch (e) {
      showToast(`Gagal mengimpor: ${String((e as Error)?.message ?? e)}`);
    } finally {
      setTransfer("");
      void load();
    }
  };

  const load = useCallback(async () => {
    if (!isNative) return;
    try {
      setStatus(await Phone.photoIndexStatus());
    } catch {
      setStatus(null);
    }
  }, []);
  useEffect(() => {
    // Status dibaca dari database native (sistem luar), diperbarui berkala selama layar terbuka.
    let alive = true;
    const tick = () => void Phone.photoIndexStatus().then((s) => alive && setStatus(s)).catch(() => {});
    if (isNative) tick();
    const t = setInterval(() => isNative && tick(), 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (!settings) return null;
  const galleryOk = settings.phoneGallery && !!access?.gallery;
  const pct = status && status.total ? Math.round((status.indexed / status.total) * 100) : 0;

  const runNow = async () => {
    setBusy(true);
    try {
      const r = await Phone.photoIndexRun({ maxMs: 30_000 });
      if (r.modelMissing) showToast("Model pembaca foto masih diunduh Google Play Services. Coba lagi beberapa menit lagi.");
      else showToast(r.remaining ? `${r.indexed} foto dibaca · ${r.remaining} lagi` : `${r.indexed} foto dibaca · selesai`);
    } catch (e) {
      showToast(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
      void load();
    }
  };

  const state = !isNative
    ? "Hanya tersedia di aplikasi Android"
    : !galleryOk
      ? "Nyalakan Galeri di Akses HP dulu"
      : !settings.photoIndex
        ? "Dijeda"
        : status?.modelMissing
          ? "Menunggu model diunduh Google Play Services"
          : status?.running
            ? "Sedang membaca foto…"
            : status && status.indexed >= status.total
              ? "Selesai"
              : "Menunggu HP diisi daya";

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Indeks foto" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group>
          <Row label="Baca foto saat mengisi daya" sub={state}>
            <Toggle label="Baca foto saat mengisi daya" checked={settings.photoIndex} onChange={(v) => void setSetting("photoIndex", v)} />
          </Row>
          {status && (
            <div className="px-3.5 py-2.5">
              <div className="flex items-baseline justify-between text-[14.5px]">
                <span>
                  {status.indexed.toLocaleString("id-ID")} dari {status.total.toLocaleString("id-ID")} foto
                </span>
                <span className="text-[12.5px] text-muted tabular-nums">{pct}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-[3px] bg-surface-2">
                <i className="block h-full origin-left bg-fg transition-transform duration-300" style={{ transform: `scaleX(${pct / 100})` }} />
              </div>
              <div className="mt-1.5 text-[12px] text-muted">
                {fmtBytes(status.bytes)}
                {status.lastRun ? ` · terakhir ${ago(status.lastRun)}` : ""}
              </div>
            </div>
          )}
        </Group>
        <p className="mx-5 -mt-1 mb-3 text-[12px] leading-[1.45] text-muted">
          Mei membaca tulisan dan mengenali isi foto (misalnya struk, dokumen, anjing, makanan) agar bisa dicari di chat. Semua dibaca di HP ini; foto tidak dikirim ke mana pun. Folder dikecualikan tidak dibaca. Indeks tidak ikut cadangan.
        </p>
        {isNative && galleryOk && (
          <div className="mx-4 mb-3 flex flex-wrap gap-2">
            <Button onClick={() => void runNow()} disabled={busy}>
              {busy ? "Membaca…" : "Baca sekarang (30 detik)"}
            </Button>
          </div>
        )}
        {isNative && (
          <Group label="Pindahkan ke Mei lain di HP ini" hint="Untuk pindah dari Mei Dev ke Mei rilis (atau sebaliknya) tanpa membaca ulang. Berisi indeks foto dan indeks isi file. Foto yang berubah setelah ekspor tetap dibaca ulang.">
            <Row label="Ekspor indeks" sub="Simpan sebagai satu file" chevron onClick={transfer === "" ? () => void doExport() : undefined} value={transfer === "export" ? "Menyiapkan…" : undefined} />
            <Row label="Impor indeks" sub="Pilih file ekspor dari Mei lain" chevron onClick={transfer === "" ? () => void doImport() : undefined} value={transfer === "import" ? "Mengimpor…" : undefined} />
          </Group>
        )}
        {isNative && (
          <Group>
            <Row label={<span className="text-danger">Hapus indeks foto</span>} onClick={() => setConfirm(true)} />
          </Group>
        )}
      </main>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Hapus indeks foto?">
        <p className="mb-4 text-[14px] text-muted">Foto tidak terhapus. Mei membaca ulang foto saat HP diisi daya.</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>Batal</Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirm(false);
              void Phone.photoIndexClear().then(() => {
                showToast("Indeks foto dihapus");
                void load();
              });
            }}
          >
            Hapus
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
