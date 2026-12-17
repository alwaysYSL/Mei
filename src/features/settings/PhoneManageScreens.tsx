import { Plus, X } from "lucide-react";
import { useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, IconButton } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { useUi } from "../../stores/ui";
import { fileBadge, fmtBytes } from "../phone/format";
import { dirName, toRel } from "../phone/paths";
import { daysLeft, emptyTrash, restoreFromTrash, useActionLog, useTrash } from "../phone/trash";

// Pengaturan → Alat → Pengelolaan (docs/BLUEPRINT.md 15.G, 15.H; mockup v1.3 nomor 12).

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
      <ScreenHeader
        title="Folder dikecualikan"
        right={
          <IconButton label="Tambah folder" onClick={() => setAdding(true)}>
            <Plus size={22} />
          </IconButton>
        }
      />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group hint="Mei tidak mencari, membaca, atau mengubah apa pun di folder ini. Path relatif terhadap penyimpanan utama, misalnya WhatsApp/Media.">
          <Row label="Folder tersembunyi" sub="Semua folder dan file berawalan titik, termasuk Sampah Mei" value="Selalu" />
          {list.map((f) => (
            <Row key={f} label={<span className="font-mono text-[13.5px]">{f}</span>}>
              <IconButton label={`Hapus ${f}`} className="size-9 text-muted" onClick={() => save(list.filter((x) => x !== f))}>
                <X size={18} />
              </IconButton>
            </Row>
          ))}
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

export function ActionLogScreen() {
  const log = useActionLog();
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Riwayat aksi" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {log && !log.length && <p className="px-5 pt-6 text-center text-[14px] text-muted">Belum ada aksi. Perubahan file dan kalender oleh Mei dicatat di sini.</p>}
        {!!log?.length && (
          <Group hint="200 aksi terakhir. Urungkan aksi dari kartunya di chat.">
            {log.map((e) => (
              <Row
                key={e.id}
                label={
                  <span className={e.undone ? "text-muted line-through" : ""}>
                    {e.summary}
                    {e.undone && <span className="ml-1.5 text-[12px] no-underline">(diurungkan)</span>}
                  </span>
                }
                sub={
                  <>
                    <span>{new Date(e.at).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                    {e.details.slice(0, 3).map((d) => (
                      <span key={d} className="block truncate font-mono text-[10.5px]">
                        {d}
                      </span>
                    ))}
                    {e.details.length > 3 && <span className="block">+{e.details.length - 3} lainnya</span>}
                  </>
                }
              />
            ))}
          </Group>
        )}
      </main>
    </div>
  );
}

export function TrashScreen() {
  const trash = useTrash();
  const showToast = useUi((s) => s.showToast);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const total = trash?.reduce((n, e) => n + e.size, 0) ?? 0;
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Sampah Mei" />
      <p className="px-5 pb-2.5 text-[12.5px] text-muted">File dihapus permanen otomatis 30 hari setelah masuk sampah.</p>
      <main className="min-h-0 flex-1 overflow-y-auto pb-4">
        {trash && !trash.length && <p className="px-5 pt-6 text-center text-[14px] text-muted">Sampah kosong.</p>}
        {!!trash?.length && (
          <Group>
            {trash.map((e) => {
              const b = fileBadge(e.name);
              return (
                <div key={e.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className="grid h-9 w-[30px] shrink-0 place-items-center rounded-[6px] text-[8px] font-extrabold text-white" style={{ background: b.color }}>
                    {b.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14.5px]">{e.name}</div>
                    <div className="truncate text-[12px] text-muted">
                      Dari {toRel(dirName(e.original)) || "penyimpanan utama"} · {fmtBytes(e.size)} · sisa {daysLeft(e)} hari
                    </div>
                  </div>
                  <Button
                    className="px-3 py-1.5 text-[12.5px]"
                    disabled={busy === e.id}
                    onClick={() => {
                      setBusy(e.id);
                      void restoreFromTrash(e.id)
                        .then((p) => showToast(`Dikembalikan ke ${p}`))
                        .catch((err) => showToast(String((err as Error)?.message ?? err)))
                        .finally(() => setBusy(null));
                    }}
                  >
                    Kembalikan
                  </Button>
                </div>
              );
            })}
          </Group>
        )}
      </main>
      {!!trash?.length && (
        <div className="pb-safe px-4 pb-4">
          <Button className="w-full !text-danger" onClick={() => setConfirm(true)}>
            Kosongkan sampah · {fmtBytes(total)}
          </Button>
        </div>
      )}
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
