import { useCallback, useEffect, useState } from "react";
import { maskKey } from "../../core/platform/secrets";
import { useLive } from "../../stores/live";
import { readKieKey } from "./kie";
import { refreshCredits } from "./runner";

/** Status kunci kie.ai (`null` selama dibaca) dan sisa kredit. Kredit dibaca ulang saat layar dibuka. */
export function useKie() {
  const [masked, setMasked] = useState<string | null | undefined>(undefined);
  const credits = useLive((s) => s.credits);
  const reload = useCallback(async () => {
    const k = await readKieKey();
    setMasked(k ? maskKey(k) : null);
    if (k) void refreshCredits();
    else useLive.getState().setCredits(null);
  }, []);
  useEffect(() => {
    // Kunci dibaca dari secure storage (sistem luar), lalu disimpan di state.
    let alive = true;
    void readKieKey().then((k) => {
      if (!alive) return;
      setMasked(k ? maskKey(k) : null);
      if (k) void refreshCredits();
    });
    return () => {
      alive = false;
    };
  }, []);
  return { hasKey: masked === undefined ? null : !!masked, masked: masked ?? null, credits, reload };
}
