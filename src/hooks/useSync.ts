import { useState, useEffect, useCallback, useRef } from 'react';
import { networkStatus } from '../services/networkStatus';
import { SyncEngine, getSharedSyncEngine } from '../db/sync/index';
import { syncStatusRepository } from '../db/repositories/SyncStatusRepository';
import type { SyncEvent } from '../db/sync/types';

interface SyncState {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncTime: Date | null;
  failedCount: number;
  conflictCount: number;
}

function getSyncEngine(): SyncEngine {
  const engine = getSharedSyncEngine();
  engine.startAutoSync();
  return engine;
}

export function useSync() {
  const [state, setState] = useState<SyncState>({
    isOnline: navigator.onLine,
    isSyncing: false,
    pendingCount: 0,
    lastSyncTime: null,
    failedCount: 0,
    conflictCount: 0,
  });
  const intervalRef = useRef<ReturnType<typeof setInterval>>();
  const engineRef = useRef<SyncEngine>(getSyncEngine());
  const syncingRef = useRef(false);

  const refreshStats = useCallback(async () => {
    try {
      const [pendingCount, health] = await Promise.all([
        engineRef.current.getPendingCount(),
        syncStatusRepository.getOverallHealth(),
      ]);
      setState(prev => ({
        ...prev,
        pendingCount,
        isSyncing: engineRef.current.getStats().isSyncing,
        lastSyncTime: health.lastSyncTime ? new Date(health.lastSyncTime) : prev.lastSyncTime,
        failedCount: health.failedSyncs,
        conflictCount: health.conflicts,
      }));
    } catch { /* silent fail for stats refresh */ }
  }, []);

  const syncNow = useCallback(async () => {
    if (!networkStatus.isOnline || syncingRef.current) return;
    syncingRef.current = true;
    setState(prev => ({ ...prev, isSyncing: true }));
    try {
      const result = await engineRef.current.forceSyncNow();
      setState(prev => ({
        ...prev,
        lastSyncTime: new Date(),
        isSyncing: false,
        pendingCount: Math.max(0, prev.pendingCount - result.uploaded),
      }));
      await refreshStats();
    } catch (err) {
      console.error('Sync error:', err);
      setState(prev => ({ ...prev, isSyncing: false }));
    } finally {
      syncingRef.current = false;
    }
  }, [refreshStats]);

  useEffect(() => {
    const unsub = networkStatus.subscribe(async (online) => {
      setState(prev => ({ ...prev, isOnline: online }));
      if (online) {
        await syncNow();
      }
    });

    const unsubEngine = engineRef.current.subscribe((event: SyncEvent) => {
      if (event.type === 'sync_complete' || event.type === 'sync_error') {
        refreshStats();
      }
    });

    return () => {
      unsub();
      unsubEngine();
    };
  }, [syncNow, refreshStats]);

  useEffect(() => {
    refreshStats();
    intervalRef.current = setInterval(() => {
      refreshStats();
      if (networkStatus.isOnline) {
        syncNow();
      }
    }, 30000);
    return () => clearInterval(intervalRef.current);
  }, [refreshStats, syncNow]);

  return { ...state, syncNow, refreshStats, engine: engineRef.current };
}
