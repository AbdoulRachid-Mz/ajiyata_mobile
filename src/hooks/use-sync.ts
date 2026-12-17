import { useSync } from "@/contexts/sync-context";
import type { SyncEntity } from "@/features/sync/types";
import { useMutation, useQuery } from "@tanstack/react-query";

export const useSyncAll = () => {
  const { syncNow, refreshStatus } = useSync();

  return useMutation({
    mutationFn: syncNow,
    onSuccess: () => {
      void refreshStatus();
    },
  });
};

export const useSyncEntity = () => {
  const { syncNow, refreshStatus } = useSync();

  return useMutation({
    // The outbox engine pushes every due entry; per-entity push is not
    // exposed anymore (single-engine design). The entity param is kept
    // for API compatibility with existing callers.
    mutationFn: async (_params: { entityName: SyncEntity }) => {
      await syncNow();
    },
    onSuccess: () => {
      void refreshStatus();
    },
  });
};

export const useSyncStatus = () => {
  const { syncStatus, refreshStatus } = useSync();

  return useQuery({
    queryKey: ["sync-status"],
    queryFn: async () => {
      await refreshStatus();
      return syncStatus;
    },
    enabled: false,
    initialData: syncStatus,
  });
};
