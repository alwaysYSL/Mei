import { Loader, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, IconButton, Segmented, Toggle } from "../../components/ui/controls";
import { Chips, Group, Row, SearchField, StatCards } from "../../components/ui/list";
import { Sheet } from "../../components/ui/overlay";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import type { Memory, MemoryCategory } from "../../core/db/types";
import { useUi } from "../../stores/ui";
import { addMemory, CATEGORIES, deleteMemory, isExpired, updateMemory, useMemories } from "../memory/memory";

// Pengaturan → Ingatan Mei (docs/BLUEPRINT.md 15.M; mockup v1.9 nomor 6): angka, sakelar, cari, kategori
// sebagai chip filter.

const dateLabel = (ms: number) => new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
const today = () => new Date(new Date().toDateString()).getTime();

function ago(m: Memory): string {
  const day = 24 * 3600 * 1000;
  const d = Math.floor((today() - new Date(new Date(m.updatedAt).toDateString()).getTime()) / day);
  const when = d <= 0 ? "Hari ini" : d === 1 ? "Kemarin" : new Date(m.updatedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  if (m.expiresAt) return `${isExpired(m) ? "Kedaluwarsa" : "Berlaku sampai"} ${dateLabel(m.expiresAt)}`;
  return m.sourceTitle ? `${when} · dari chat "${m.sourceTitle}"` : when;
}

export function MemoryScreen() {
  const settings = useSettings();
  const memories = useMemories();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<MemoryCategory | "all">("all");
  const [editing, setEditing] = useState<Memory | "new" | null>(null);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (memories ?? []).filter((m) => (cat === "all" || m.category === cat) && (!q || m.text.toLowerCase().includes(q)));
  }, [memories, query, cat]);
  const catLabel = (k: MemoryCategory) => CATEGORIES.find((c) => c.key === k)?.label ?? k;
  if (!settings) return null;

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader
        title="Ingatan Mei"
        right={
          <IconButton label="Tambah ingatan" onClick={() => setEditing("new")}>
            <Plus size={22} />
          </IconButton>
        }
      />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <div className="mx-4 mt-1 mb-3">
          <StatCards
            items={[
              { value: memories?.length ?? 0, label: "ingatan" },
              { value: new Set((memories ?? []).map((m) => m.category)).size, label: "kategori" },
            ]}
          />
        </div>
        <Group hint="Ingatan yang relevan ikut terkirim ke provider AI bersama pesanmu. Ikut cadangan.">
          <Row icon={<Loader size={20} />} label="Simpan otomatis" sub="Mei mencatat hal penting">
            <Toggle label="Simpan otomatis" checked={settings.memoryAuto} onChange={(v) => void setSetting("memoryAuto", v)} />
          </Row>
        </Group>
        {memories && !memories.length && (
          <p className="px-6 pt-4 text-center text-[14px] leading-relaxed text-muted">Belum ada ingatan. Ceritakan preferensimu, proyekmu, atau orang-orang penting, dan Mei akan mengingatnya.</p>
        )}
        {!!memories?.length && (
          <>
            <SearchField value={query} onChange={setQuery} placeholder="Cari ingatan" className="mx-4 mt-4 mb-3" />
            <Chips<MemoryCategory | "all">
              label="Kategori"
              value={cat}
              onChange={setCat}
              className="mb-3"
              options={[{ value: "all", label: "Semua" }, ...CATEGORIES.map((c) => ({ value: c.key, label: c.label }))]}
            />
            {filtered.length ? (
              <Group>
                {filtered.map((m) => (
                  <Row
                    key={m.id}
                    label={<span className={isExpired(m) ? "text-muted line-through" : ""}>{m.text}</span>}
                    sub={cat === "all" ? `${catLabel(m.category)} · ${ago(m)}` : ago(m)}
                    onClick={() => setEditing(m)}
                  />
                ))}
              </Group>
            ) : (
              <p className="px-6 pt-4 text-center text-[14px] text-muted">Tidak ada ingatan yang cocok.</p>
            )}
          </>
        )}
      </main>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Tambah ingatan" : "Ubah ingatan"}>
        {editing && <MemoryForm memory={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      </Sheet>
    </div>
  );
}

function MemoryForm({ memory, onClose }: { memory: Memory | null; onClose: () => void }) {
  const showToast = useUi((s) => s.showToast);
  const [text, setText] = useState(memory?.text ?? "");
  const [category, setCategory] = useState<MemoryCategory>(memory?.category ?? "preferensi");
  const [until, setUntil] = useState(memory?.expiresAt ? new Date(memory.expiresAt).toISOString().slice(0, 10) : "");
  const [limited, setLimited] = useState(!!memory?.expiresAt);
  const save = async () => {
    const expiresAt = limited && until ? new Date(`${until}T23:59:59`).getTime() : null;
    if (memory) await updateMemory(memory.id, { text, category, expiresAt });
    else await addMemory({ text, category, expiresAt });
    showToast("Tersimpan");
    onClose();
  };
  return (
    <div className="overflow-y-auto pb-1">
      <div className="mx-0.5 mb-1.5 text-[12px] text-muted">Isi</div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={300} className={`${inputClass} resize-none leading-[1.5]`} placeholder="Contoh: Laporan kantor dalam .docx" />
      <div className="mx-0.5 mt-3.5 mb-1.5 text-[12px] text-muted">Kategori</div>
      <Segmented<MemoryCategory> full label="Kategori" value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c.key, label: c.label }))} />
      <div className="mx-0.5 mt-3.5 mb-1.5 text-[12px] text-muted">Berlaku sampai</div>
      <div className="flex items-center gap-2">
        <Segmented<"forever" | "until">
          label="Berlaku"
          value={limited ? "until" : "forever"}
          onChange={(v) => setLimited(v === "until")}
          options={[
            { value: "forever", label: "Selamanya" },
            { value: "until", label: "Tanggal" },
          ]}
        />
        {limited && <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={`${inputClass} w-auto py-2`} />}
      </div>
      {memory?.sourceTitle && <div className="mx-0.5 mt-3 text-[12px] text-muted">Dari chat "{memory.sourceTitle}" · {dateLabel(memory.createdAt)}</div>}
      <div className="mt-5 flex gap-2">
        {memory && (
          <Button
            className="flex-1 !text-danger"
            onClick={() => {
              void deleteMemory(memory.id).then(() => showToast("Dihapus"));
              onClose();
            }}
          >
            Hapus
          </Button>
        )}
        <Button variant="primary" className="flex-1 font-semibold" disabled={!text.trim() || (limited && !until)} onClick={() => void save()}>
          Simpan
        </Button>
      </div>
    </div>
  );
}
