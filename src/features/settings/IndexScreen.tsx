import { useLiveQuery } from "dexie-react-hooks";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, IconButton, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { db } from "../../core/db/db";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { useUi } from "../../stores/ui";
import { fmtBytes } from "../phone/format";
import { phoneRoot } from "../phone/paths";

// Pengaturan → Alat → Indeks isi file (docs/BLUEPRINT.md 15.N; mockup v1.5 nomor 11).

const DEFAULTS = ["Documents", "Download"];

function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}

export function IndexScreen() {
  const settings = useSettings();
  const showToast = useUi((s) => s.showToast);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState(false);
  const stats = useLiveQuery(async () => {
    const all = await db.contentIndex.toArray();
    return {
      count: all.length,
      bytes: all.reduce((n, e) => n + e.text.length * 2 + 120, 0),
      last: all.reduce((n, e) => Math.max(n, e.indexedAt), 0),
      byPath: all.map((e) => e.path),
    };
  }, []);
  if (!settings) return null;
  const folders = settings.indexFolders;
  const shown = [...DEFAULTS, ...folders.filter((f) => !DEFAULTS.includes(f))];
  const count = (f: string) => stats?.byPath.filter((p) => p.startsWith(`${phoneRoot()}/${f}/`)).length ?? 0;
  const save = (next: string[]) => void setSetting("indexFolders", next);
  const add = () => {
    const v = value.trim().replace(/^\/+|\/+$/g, "").replace(/^storage\/emulated\/0\//, "").replace(/^sdcard\//, "");
    if (v && !folders.includes(v)) save([...folders, v]);
    setValue("");
    setAdding(false);
  };

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader
        title="Indeks isi file"
        right={
          <IconButton label="Tambah folder" onClick={() => setAdding(true)}>
            <Plus size={22} />
          </IconButton>
        }
      />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group hint={stats ? `${stats.count.toLocaleString("id-ID")} file · ${fmtBytes(stats.bytes)}${stats.last ? ` · diperbarui ${ago(stats.last)}` : ""}` : undefined}>
          {shown.map((f) => {
            const on = folders.includes(f);
            const sub = `${count(f).toLocaleString("id-ID")} file terindeks`;
            return DEFAULTS.includes(f) ? (
              <Row key={f} label={f} sub={sub}>
                <Toggle label={f} checked={on} onChange={(v) => save(v ? [...folders, f] : folders.filter((x) => x !== f))} />
              </Row>
            ) : (
              <Row key={f} label={<span className="font-mono text-[13.5px]">{f}</span>} sub={sub}>
                <IconButton label={`Hapus ${f}`} className="size-9 text-muted" onClick={() => save(folders.filter((x) => x !== f))}>
                  <X size={18} />
                </IconButton>
              </Row>
            );
          })}
        </Group>
        <p className="mx-5 -mt-1 mb-3 text-[12px] leading-[1.45] text-muted">
          Folder lain diindeks hanya jika ditambah di sini atau diminta di chat. TXT, MD, CSV, DOCX, PDF, XLSX, PPTX, EPUB. Teks disimpan hanya di HP ini dan tidak ikut cadangan. File yang berubah dibaca ulang saat dicari. Untuk memindahkan indeks ke Mei lain di HP ini, pakai Ekspor indeks di layar Indeks foto.
        </p>
        <Group>
          <Row label={<span className="text-danger">Hapus indeks</span>} onClick={() => setConfirm(true)} />
        </Group>
      </main>
      <Dialog open={adding} onClose={() => setAdding(false)} title="Tambah folder">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="Contoh: WhatsApp/Media/WhatsApp Documents" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={`${inputClass} font-mono`} />
          <div className="mt-3 flex justify-end gap-2">
            <Button onClick={() => setAdding(false)}>Batal</Button>
            <Button variant="primary" type="submit" disabled={!value.trim()}>
              Tambah
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Hapus indeks?">
        <p className="mb-4 text-[14px] text-muted">File di HP tidak terhapus. Indeks dibuat ulang saat Mei mencari isi lagi.</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>Batal</Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirm(false);
              void db.contentIndex.clear().then(() => showToast("Indeks dihapus"));
            }}
          >
            Hapus
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
