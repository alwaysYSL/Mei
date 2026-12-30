import { Bell, Bot, Check, Folder, KeyRound, LoaderCircle, SquareArrowOutUpRight, Trash2 } from "lucide-react";
import { useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, Toggle } from "../../components/ui/controls";
import { Group, Row, Section } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { useModel } from "../../core/db/repositories/providers";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { openExternal } from "../../core/platform/native";
import { deleteSecret, saveSecret } from "../../core/platform/secrets";
import { useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { getCredits, KIE_DASHBOARD, KIE_KEY, KieError } from "./kie";
import { fmtCredits } from "./models";
import { useKie } from "./useKie";

// Pengaturan → Alat → Imagine (docs/BLUEPRINT.md 15.W; mockup Imagine nomor 9).

export function ImagineSettingsScreen() {
  const settings = useSettings();
  const { masked, credits, reload } = useKie();
  const helper = useModel(settings?.imagineHelperModel ?? settings?.defaultModelRef ?? null);
  const setModelSheet = useUi((s) => s.setModelSheet);
  const showToast = useUi((s) => s.showToast);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!settings) return null;

  const save = async () => {
    const k = value.trim();
    if (!k) return;
    setBusy(true);
    setError(null);
    try {
      const n = await getCredits(k);
      await saveSecret(KIE_KEY, k);
      useLive.getState().setCredits(n);
      await reload();
      setEditing(false);
      setValue("");
      showToast("Kunci kie.ai tersimpan");
    } catch (e) {
      setError(e instanceof KieError ? e.message : "Kunci tidak bisa diuji. Periksa internet.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Imagine" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {masked && (
          <Section className="[&>h2]:mt-1.5">
            <div className="rounded-[20px] bg-surface px-[18px] py-4">
              <div className="text-[28px] font-bold tracking-[-0.02em]">
                {fmtCredits(credits)}
                <span className="ml-1.5 text-[14px] font-medium text-muted">kredit</span>
              </div>
              <div className="text-[12.5px] text-muted">{credits !== null ? `± $${(credits * 0.005).toLocaleString("id-ID", { maximumFractionDigits: 2 })} · kie.ai` : "kie.ai"}</div>
            </div>
          </Section>
        )}

        <Group hint="Kunci disimpan di penyimpanan aman Android dan tidak ikut cadangan. Pakai kunci khusus untuk Mei dan beri batas kredit harian di dashboard kie.ai.">
          <Row icon={<KeyRound size={20} />} label="Kunci API kie.ai" onClick={() => setEditing(true)}>
            {masked && <Check size={16} className="shrink-0 text-ok" aria-label="Teruji" />}
            <span className={`shrink-0 text-muted ${masked ? "font-mono text-[13px]" : "text-[14px]"}`}>{masked ?? "Belum diisi"}</span>
          </Row>
          <Row icon={<SquareArrowOutUpRight size={20} />} label="Buka dashboard kie.ai" sub="Buat kunci, isi kredit, atur batas" onClick={() => void openExternal(KIE_DASHBOARD)} />
          {masked && (
            <Row
              icon={<Trash2 size={20} />}
              label="Hapus kunci"
              danger
              onClick={() =>
                void deleteSecret(KIE_KEY).then(async () => {
                  await reload();
                  showToast("Kunci kie.ai dihapus");
                })
              }
            />
          )}
        </Group>

        <Section>
          <p className="mx-1.5 text-[12.5px] leading-[1.5] text-muted">Model gambar dan video dari provider yang terpasang (misalnya Kenari) muncul sendiri di Imagine dan memakai API key provider itu, tanpa kunci kie.ai.</p>
        </Section>

        <Group label="Simpan">
          <Row icon={<Folder size={20} />} label="Simpan ke galeri" sub={settings.imagineGallery ? "Pictures/Mei/Imagine/Image dan /Video" : "Hanya di folder Mei"}>
            <Toggle label="Simpan ke galeri" checked={settings.imagineGallery} onChange={(v) => void setSetting("imagineGallery", v)} />
          </Row>
          {isNative && (
            <Row icon={<Bell size={20} />} label="Notifikasi selesai" sub="Saat Mei di latar belakang">
              <Toggle label="Notifikasi selesai" checked={settings.imagineNotify} onChange={(v) => void setSetting("imagineNotify", v)} />
            </Row>
          )}
        </Group>

        <Group label="Bantu prompt" hint="Model chat yang menulis prompt bahasa Inggris dari permintaanmu.">
          <Row icon={<Bot size={20} />} label="Model" value={helper?.name ?? "Pilih model"} onClick={() => setModelSheet(true)} />
        </Group>
      </main>

      <Dialog open={editing} onClose={() => (busy ? undefined : setEditing(false))} title="Kunci API kie.ai">
        <input
          autoFocus
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Tempel kunci dari kie.ai/api-key"
          className={`${inputClass} mb-2 font-mono text-[14px]`}
        />
        {error && <p className="mb-2 text-[13px] text-danger">{error}</p>}
        <p className="mb-4 text-[12.5px] leading-[1.5] text-muted">Mei menguji kunci dengan membaca sisa kredit (gratis).</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setEditing(false)} disabled={busy}>
            Batal
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !value.trim()}>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : "Simpan"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
