import { useCallback, useEffect, useState } from "react";
import { DEFAULT_CONFIG, tauriApi, type AppConfig } from "../lib/tauriApi";

export function useOverlaySettings() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    let unlisten: (() => void) | null = null;

    tauriApi
      .getConfig()
      .then((cfg) => {
        if (mounted) {
          setConfig(cfg);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (mounted) setLoaded(true);
      });

    tauriApi
      .onConfigChanged((cfg) => {
        if (mounted) setConfig(cfg);
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      mounted = false;
      if (unlisten) unlisten();
    };
  }, []);

  const patchConfig = useCallback(
    async (partial: Partial<AppConfig>) => {
      const next: AppConfig = { ...config, ...partial };
      setConfig(next);
      try {
        const saved = await tauriApi.updateConfig(next);
        setConfig(saved);
        return saved;
      } catch (err) {
        console.error("Failed to persist config:", err);
        return next;
      }
    },
    [config],
  );

  return { config, loaded, patchConfig };
}
