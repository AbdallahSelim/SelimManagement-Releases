import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { SyncEngine, getSharedSyncEngine } from './sync/index';
import { cloudinaryService } from './cloudinary/index';
import { db } from './database';
import { networkStatus } from '../services/networkStatus';
import type { SyncEvent, SyncProgress } from './sync/types';

interface DatabaseContextType {
  syncEngine: SyncEngine;
  cloudinary: typeof cloudinaryService;
  isOnline: boolean;
  syncStatus: {
    isSyncing: boolean;
    pendingCount: number;
    lastSyncTime: Date | null;
  };
  forceSync: () => Promise<void>;
  getDb: () => typeof db;
}

const DatabaseContext = createContext<DatabaseContextType | null>(null);

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [syncEngine] = useState(() => getSharedSyncEngine());
  const [isOnline, setIsOnline] = useState(networkStatus.isOnline);
  const [syncStatus, setSyncStatus] = useState({
    isSyncing: false,
    pendingCount: 0,
    lastSyncTime: null as Date | null,
  });

  useEffect(() => {
    const unsubNetwork = networkStatus.subscribe((online) => {
      setIsOnline(online);
      if (online) {
        syncEngine.forceSyncNow();
        cloudinaryService.processUploadQueue();
      }
    });

    const unsubSync = syncEngine.subscribe((event: SyncEvent) => {
      if (event.type === 'sync_complete' || event.type === 'sync_error') {
        syncEngine.getPendingCount().then(count => {
          setSyncStatus(prev => ({
            ...prev,
            pendingCount: count,
            lastSyncTime: new Date(),
          }));
        });
      }
    });

    syncEngine.startAutoSync();
    if (networkStatus.isOnline) {
      syncEngine.forceSyncNow();
    }

    const interval = setInterval(async () => {
      const count = await syncEngine.getPendingCount();
      setSyncStatus(prev => ({ ...prev, pendingCount: count }));
    }, 10000);

    return () => {
      unsubNetwork();
      unsubSync();
      clearInterval(interval);
      syncEngine.destroy();
    };
  }, [syncEngine]);

  const forceSync = useCallback(async () => {
    setSyncStatus(prev => ({ ...prev, isSyncing: true }));
    await syncEngine.forceSyncNow();
    const count = await syncEngine.getPendingCount();
    setSyncStatus(prev => ({ ...prev, isSyncing: false, pendingCount: count, lastSyncTime: new Date() }));
  }, [syncEngine]);

  return (
    <DatabaseContext.Provider value={{
      syncEngine,
      cloudinary: cloudinaryService,
      isOnline,
      syncStatus,
      forceSync,
      getDb: () => db,
    }}>
      {children}
    </DatabaseContext.Provider>
  );
}

export function useDatabase(): DatabaseContextType {
  const context = useContext(DatabaseContext);
  if (!context) {
    throw new Error('useDatabase must be used within DatabaseProvider');
  }
  return context;
}

export function useLiveQuery<T>(
  queryFn: () => Promise<T>,
  deps: any[] = []
): { data: T | null; loading: boolean; error: Error | null; refresh: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey(k => k + 1), []);

  useEffect(() => {
    let mounted = true;
    setLoading(true);

    queryFn()
      .then(result => {
        if (mounted) {
          setData(result);
          setLoading(false);
        }
      })
      .catch(err => {
        if (mounted) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setLoading(false);
        }
      });

    return () => { mounted = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, ...deps]);

  return { data, loading, error, refresh };
}
