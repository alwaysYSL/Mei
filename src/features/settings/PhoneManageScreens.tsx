import { CalendarDays, Eye, FileText, Folder, FolderX, Image, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, IconButton } from "../../components/ui/controls";
import { Group, Row, StatCards } from "../../components/ui/list";
import { dateGroup, GROUP_ORDER } from "../../core/utils/date-groups";
import { Dialog } from "../../components/ui/overlay";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { useUi } from "../../stores/ui";
import { fmtBytes } from "../phone/format";
import { dirName, toRel } from "../phone/paths";
import { daysLeft, emptyTrash, restoreFromTrash, useActionLog, useTrash } from "../phone/trash";

// Pengaturan → Akses HP → Kelola (docs/BLUEPRINT.md 15.G, 15.H; mockup v1.9 nomor 15–17).

export function ExcludedFoldersScreen() {
  const settings = useSettings();
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  if (!settings) return null;
  const list = settings.excludedFolders;
  const save = (next: string[]) => void setSetting("excludedFolders", next);
  const add = () => {
    const v = value.trim().replace(/^\/+|\/+$/g, "").replace(/^storage\/emulated\/0\//, "").replace(/^sdcard\//, "");
    if (v && !list.includes(v)) save([...list, v]);
    setValue("");
    setAdding(false);
  };
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Folder dikecualikan" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group className="mt-1">
          {list.map((f) => (
            <Row key={f} icon={<FolderX size={20} />} label={f}>
              <IconButton label={`Hapus ${f}`} className="-mr-2 size-9 text-muted" onClick={() => save(list.filter((x) => x !== f))}>
                <X size={18} />
              </IconButton>
            </Row>
          ))}
          <Row icon={<Eye size={20} />} label="Folder tersembunyi" sub="Berawalan titik, termasuk sampah">
            <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px] text-muted">Selalu</span>
          </Row>
        </Group>
        <Group hint="Mei tidak mencari, membaca, atau mengubah isi folder ini.">
          <Row icon={<Plus size={20} />} label="Tambah folder" onClick={() => setAdding(true)} />
        </Group>
      </main>
      <Dialog open={adding} onClose={() => setAdding(false)} title="Tambah folder">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Contoh: Documents/Pribadi"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={`${inputClass} font-mono`}
          />
          <div className="mt-3 flex justify-end gap-2">
            <Button onClick={() => setAdding(false)}>Batal</Button>
            <Button variant="primary" type="submit" disabled={!value.trim()}>
              Tambah
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function actionIcon(summary: string) {
  const t = summary.toLowerCase();
  if (/acara|kalender|jadwal/.test(t)) return <CalendarDays size={20} />;
  if (/sampah|hapus/.test(t)) return <Trash2 size={20} />;
  if (/pindah|salin|folder|rapikan/.test(t)) return <Folder size={20} />;
  if (/ubah|tulis|buat|ganti nama/.test(t)) return <Pencil size={20} />;
  return <FileText size={20} />;
}

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

export function ActionLogScreen() {
  const log = useActionLog();
  // Ketuk aksi untuk melihat rinciannya (path yang berubah).
  const [open, setOpen] = useState<string | null>(null);
  const groups = GROUP_ORDER.map((g) => ({ g, items: (log ?? []).filter((e) => dateGroup(e.at) === g) })).filter((x) => x.items.length);
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Riwayat aksi" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {log && !log.length && <p className="px-5 pt-6 text-center text-[14px] text-muted">Belum ada aksi. Perubahan file dan kalender oleh Mei dicatat di sini.</p>}
        {groups.map(({ g, items }, gi) => (
          <Group key={g} label={g} hint={gi === groups.length - 1 ? "200 aksi terakhir. Urungkan dari kartunya di chat." : undefined}>
            {items.map((e) => (
              <Row
                key={e.id}
                icon={actionIcon(e.summary)}
                onClick={e.details.length ? () => setOpen(open === e.id ? null : e.id) : undefined}
                label={<span className={e.undone ? "text-muted line-through" : ""}>{e.summary}</span>}
                sub={
                  <>
                    {g === "Hari ini" || g === "Kemarin" ? hhmm(e.at) : new Date(e.at).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    {e.undone && " · diurungkan"}
                    {open === e.id && (
                      <>
                        {e.details.slice(0, 8).map((d) => (
                          <span key={d} className="mt-0.5 block truncate font-mono text-[11px]">
                            {d}
                          </span>
                        ))}
                        {e.details.length > 8 && <span className="block">+{e.details.length - 8} lainnya</span>}
                      </>
                    )}
                  </>
                }
              />
            ))}
          </Group>
        ))}
      </main>
    </div>
  );
}

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic|bmp)$/i;

export function TrashScreen() {
  const trash = useTrash();
  const showToast = useUi((s) => s.showToast);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const total = trash?.reduce((n, e) => n + e.size, 0) ?? 0;
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Sampah Mei" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <div className="mx-4 mt-1 mb-3">
          <StatCards
            items={[
              { value: trash?.length ?? 0, label: "file" },
              { value: fmtBytes(total), label: "dihapus otomatis 30 hari" },
            ]}
          />
        </div>
        {trash && !trash.length && <p className="px-5 pt-4 text-center text-[14px] text-muted">Sampah kosong.</p>}
        {!!trash?.length && (
          <>
            <Group>
              {trash.map((e) => (
                <Row
                  key={e.id}
                  icon={IMAGE_EXT.test(e.name) ? <Image size={20} /> : <FileText size={20} />}
                  label={<span className="block truncate">{e.name}</span>}
                  sub={`${toRel(dirName(e.original)) || "Penyimpanan utama"} · ${fmtBytes(e.size)} · ${daysLeft(e)} hari lagi`}
                >
                  <IconButton
                    label={`Kembalikan ${e.name}`}
                    className="-mr-2 text-muted"
                    disabled={busy === e.id}
                    onClick={() => {
                      setBusy(e.id);
                      void restoreFromTrash(e.id)
                        .then((p) => showToast(`Dikembalikan ke ${p}`))
                        .catch((err) => showToast(String((err as Error)?.message ?? err)))
                        .finally(() => setBusy(null));
                    }}
                  >
                    <RotateCcw size={19} />
                  </IconButton>
                </Row>
              ))}
            </Group>
            <Group hint="Ketuk ikon panah untuk mengembalikan file ke folder asalnya.">
              <Row icon={<Trash2 size={20} />} danger label="Kosongkan sampah" onClick={() => setConfirm(true)} />
            </Group>
          </>
        )}
      </main>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Kosongkan sampah?">
        <p className="mb-4 text-[14px] text-muted">
          {trash?.length ?? 0} file ({fmtBytes(total)}) dihapus permanen dan tidak bisa dikembalikan.
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>Batal</Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirm(false);
              void emptyTrash().then((n) => showToast(`${n} file dihapus permanen`));
            }}
          >
            Kosongkan
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
