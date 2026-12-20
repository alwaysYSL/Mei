import { useLiveQuery } from "dexie-react-hooks";
import { Folder, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, IconButton, Toggle } from "../../components/ui/controls";
import { Group, Row, StatCards } from "../../components/ui/list";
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
      <ScreenHeader title="Indeks isi file" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <div className="mx-4 mt-1 mb-3">
          <StatCards
            items={[
              { value: (stats?.count ?? 0).toLocaleString("id-ID"), label: "file terindeks" },
              { value: fmtBytes(stats?.bytes ?? 0), label: stats?.last ? `diperbarui ${ago(stats.last)}` : "di HP ini" },
            ]}
          />
        </div>
        <Group label="Folder" hint="TXT, MD, CSV, DOCX, PDF, XLSX, PPTX, EPUB. Folder lain diindeks saat diminta di chat. Teks hanya di HP ini, tidak ikut cadangan.">
          {shown.map((f) => {
            const on = folders.includes(f);
            const sub = `${count(f).toLocaleString("id-ID")} file`;
            return DEFAULTS.includes(f) ? (
              <Row key={f} icon={<Folder size={20} />} label={f} sub={sub}>
                <Toggle label={f} checked={on} onChange={(v) => save(v ? [...folders, f] : folders.filter((x) => x !== f))} />
              </Row>
            ) : (
              <Row key={f} icon={<Folder size={20} />} label={f} sub={sub}>
                <IconButton label={`Hapus ${f}`} className="-mr-2 size-9 text-muted" onClick={() => save(folders.filter((x) => x !== f))}>
                  <X size={18} />
                </IconButton>
              </Row>
            );
          })}
          <Row icon={<Plus size={20} />} label="Tambah folder" onClick={() => setAdding(true)} />
        </Group>
        <Group hint="Pindah ke Mei lain di HP ini: Ekspor indeks di layar Indeks foto.">
          <Row icon={<Trash2 size={20} />} danger label="Hapus indeks" onClick={() => setConfirm(true)} />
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
