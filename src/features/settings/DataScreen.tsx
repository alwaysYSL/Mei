import { logout as logoutGitHub } from "../github/auth";
import { FolderDown, Share2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Dialog, Sheet } from "../../components/ui/overlay";
import {
  applyBackup,
  backupFileName,
  BackupError,
  buildBackup,
  dataStats,
  parseBackup,
  wipeDatabase,
  type Backup,
  type DataStats,
  type ImportMode,
} from "../../core/db/backup";
import { cancelAllReminders } from "../reminders/reminders";
import { isNative } from "../../core/platform";
import { Phone } from "../../core/platform/phone";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { saveToDocuments, shareFile } from "../../core/platform/native";
import { clearAllSecrets, deleteApiKey, readApiKey } from "../../core/platform/secrets";
import { useUi } from "../../stores/ui";
import { stopAll } from "../chat/chat.service";
import { COPY, exportAgo } from "../persona/microcopy";

// Data dan cadangan (docs/BLUEPRINT.md 7.G, docs/DESIGN.md 6): ukuran data, export, import, hapus semua.

const WIPE_WORD = "HAPUS";

function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
}

export function DataScreen() {
  const settings = useSettings();
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const [stats, setStats] = useState<DataStats | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  // Lampiran bisa besar, jadi tidak ikut kecuali dipilih (docs/BLUEPRINT.md 15.B).
  const [withAttachments, setWithAttachments] = useState(false);
  const [pending, setPending] = useState<Backup | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const refresh = () => void dataStats().then(setStats);
  useEffect(refresh, []);

  const fail = (e: unknown) => showToast(e instanceof BackupError ? e.message : `Gagal: ${String((e as Error)?.message ?? e)}`);

  const doExport = async (how: "share" | "documents") => {
    setExportOpen(false);
    setBusy(true);
    try {
      const text = JSON.stringify(await buildBackup(__APP_VERSION__, Date.now(), { attachments: withAttachments }));
      const name = backupFileName();
      if (how === "share") {
        if (!(await shareFile(name, text))) return;
        showToast("Cadangan dibuat");
      } else {
        showToast(`Tersimpan di ${await saveToDocuments(name, text)}`);
      }
      await setSetting("lastExportAt", Date.now());
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPending(parseBackup(await f.text()));
      setImportOpen(true);
    } catch (e) {
      fail(e);
    } finally {
      if (file.current) file.current.value = "";
    }
  };

  const doImport = async (mode: ImportMode) => {
    if (!pending) return;
    setImportOpen(false);
    setBusy(true);
    try {
      await stopAll();
      const r = await applyBackup(pending, mode, async (id) => (await readApiKey(id)).status === "ok");
      await Promise.all(r.removedProviderIds.map((id) => deleteApiKey(id)));
      showToast(
        r.providersNeedingKey.length
          ? `${r.conversations} chat diimpor. Masukkan ulang API key ${r.providersNeedingKey.join(", ")}.`
          : `${r.conversations} chat diimpor.`,
      );
      refresh();
      if (r.providersNeedingKey.length) navigate("/settings/providers");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const doWipe = async () => {
    setBusy(true);
    try {
      await stopAll();
      // Notifikasi pengingat yang sudah dijadwalkan ikut dibatalkan.
      await cancelAllReminders();
      // Indeks foto ada di database native, bukan di Dexie.
      if (isNative) await Phone.photoIndexClear().catch(() => {});
      await wipeDatabase();
      await clearAllSecrets();
      // Token GitHub ikut terhapus; lupakan juga salinan di memori.
      await logoutGitHub();
      // Muat ulang dari awal agar tidak ada state lama yang tersisa di memori.
      window.location.replace("/");
    } catch (e) {
      setBusy(false);
      fail(e);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Data dan cadangan" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group label="Di perangkat ini">
          <Row
            label={stats ? `${stats.conversations} chat · ${stats.messages} pesan` : "Menghitung…"}
            sub={stats?.bytes ? `Sekitar ${formatBytes(stats.bytes)} terpakai` : undefined}
          />
        </Group>

        <Group label="Cadangan" hint={COPY.backupHint}>
          <Row label="Export" sub={settings ? exportAgo(settings.lastExportAt) : undefined} onClick={busy ? undefined : () => setExportOpen(true)} chevron />
          <Row label="Import" sub="Dari file cadangan Mei (.json)" onClick={busy ? undefined : () => file.current?.click()} chevron />
        </Group>

        <Group>
          <Row label={<span className="text-danger">Hapus semua data</span>} sub="Chat, provider, API key, dan pengaturan" onClick={busy ? undefined : () => setWipeOpen(true)} chevron />
        </Group>

        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      </main>

      <Sheet open={exportOpen} onClose={() => setExportOpen(false)} title="Export cadangan">
        <div className="flex flex-col">
          <div className="mb-1 flex items-center gap-3 rounded-md px-2 py-2.5">
            <span className="min-w-0 flex-1 text-[15px]">
              Sertakan lampiran
              <span className="block text-[12.5px] text-muted">Gambar dan dokumen di chat. File cadangan bisa jauh lebih besar.</span>
            </span>
            <Toggle label="Sertakan lampiran" checked={withAttachments} onChange={setWithAttachments} />
          </div>
          <SheetOption icon={<Share2 size={18} />} label="Bagikan file" sub="Simpan ke Drive, kirim ke diri sendiri, dan lain-lain" onClick={() => void doExport("share")} />
          <SheetOption icon={<FolderDown size={18} />} label="Simpan ke HP" sub="Folder Documents/Mei" onClick={() => void doExport("documents")} />
        </div>
      </Sheet>

      <Dialog open={importOpen} onClose={() => setImportOpen(false)} title="Import cadangan">
        {pending && <ImportChoice backup={pending} onCancel={() => setImportOpen(false)} onPick={(m) => void doImport(m)} />}
      </Dialog>

      <Dialog open={wipeOpen} onClose={() => setWipeOpen(false)} title="Hapus semua data">
        {wipeOpen && <WipeForm busy={busy} onCancel={() => setWipeOpen(false)} onConfirm={() => void doWipe()} />}
      </Dialog>
    </div>
  );
}

function ImportChoice({ backup, onCancel, onPick }: { backup: Backup; onCancel: () => void; onPick: (m: ImportMode) => void }) {
  const [confirmReplace, setConfirmReplace] = useState(false);
  const n = backup.data.conversations.length;
  const when = backup.exportedAt ? new Date(backup.exportedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : null;
  if (confirmReplace) {
    return (
      <>
        <p className="mb-4 text-[14px] text-muted">{COPY.confirmReplace}</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirmReplace(false)}>Kembali</Button>
          <Button variant="danger" onClick={() => onPick("replace")}>Ganti semua</Button>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="mb-1 text-[14px]">
        {n} chat{when ? `, dibuat ${when}` : ""}.
      </p>
      <p className="mb-4 text-[13.5px] text-muted">Gabungkan menambahkan chat dari file ke data yang ada. Ganti semua menghapus data di perangkat ini lebih dulu.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onCancel}>Batal</Button>
        <Button onClick={() => setConfirmReplace(true)}>Ganti semua</Button>
        <Button variant="primary" onClick={() => onPick("merge")}>Gabungkan</Button>
      </div>
    </>
  );
}

function WipeForm({ busy, onCancel, onConfirm }: { busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const [word, setWord] = useState("");
  const ok = word.trim().toUpperCase() === WIPE_WORD;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) onConfirm();
      }}
    >
      <p className="mb-3 text-[14px] text-muted">{COPY.confirmWipe}</p>
      <input
        autoFocus
        value={word}
        onChange={(e) => setWord(e.target.value)}
        placeholder={WIPE_WORD}
        autoCapitalize="characters"
        autoComplete="off"
        aria-label={`Ketik ${WIPE_WORD}`}
        className={`${inputClass} mb-4`}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Batal</Button>
        <Button variant="danger" type="submit" disabled={!ok || busy}>
          Hapus semua
        </Button>
      </div>
    </form>
  );
}

function SheetOption({ icon, label, sub, onClick }: { icon: ReactNode; label: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="ripple flex items-center gap-3 rounded-md px-2 py-3 text-left text-[15px]">
      {icon}
      <span>
        {label}
        <span className="block text-[12.5px] text-muted">{sub}</span>
      </span>
    </button>
  );
}
