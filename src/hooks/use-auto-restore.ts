import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAppStore } from "@/stores/app-store";
import { Storage } from "@/lib/storage";
import {
  getAutoRestoreConfig,
  runAutoRestoreIfDue,
  saveAutoRestoreConfig,
  setAutoRestoreEnabled,
  updateAutoRestoreFrequency,
} from "@/features/restore-points/auto-restore.service";
import {
  DEFAULT_AUTO_RESTORE_CONFIG,
  type AutoRestoreConfig,
  type AutoRestoreFrequency,
} from "@/features/restore-points/auto-restore-policy";

export function useAutoRestore() {
  const userId = useAppStore((s) => s.currentUser?.id ?? null);
  const firebaseUid = useAppStore((s) => s.currentUser?.firebaseUid ?? null);
  const [config, setConfig] = useState<AutoRestoreConfig>(DEFAULT_AUTO_RESTORE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);

  const refresh = useCallback(async () => {
    const next = await getAutoRestoreConfig(userId);
    setConfig(next);
    setLoading(false);
    return next;
  }, [userId]);

  const runIfDue = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    try {
      const deviceId = await Storage.getCurrentDeviceId();
      const result = await runAutoRestoreIfDue({ userId, firebaseUid, deviceId });
      setConfig(result.config);
      return result;
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [userId, firebaseUid]);

  useEffect(() => {
    void (async () => {
      await refresh();
      await runIfDue();
    })();
  }, [refresh, runIfDue]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void runIfDue();
      }
    });
    return () => sub.remove();
  }, [runIfDue]);

  const setEnabled = useCallback(
    async (enabled: boolean) => {
      const next = await setAutoRestoreEnabled(userId, enabled);
      setConfig(next);
      if (enabled) {
        await runIfDue();
      }
      return next;
    },
    [userId, runIfDue]
  );

  const setFrequency = useCallback(
    async (frequency: AutoRestoreFrequency) => {
      const next = await updateAutoRestoreFrequency(userId, frequency);
      setConfig(next);
      await runIfDue();
      return next;
    },
    [userId, runIfDue]
  );

  const reload = useCallback(async () => {
    const next = await getAutoRestoreConfig(userId);
    setConfig(next);
    return next;
  }, [userId]);

  return {
    config,
    loading,
    running,
    refresh: reload,
    runIfDue,
    setEnabled,
    setFrequency,
    save: saveAutoRestoreConfig,
  };
}
