import { db as erpDb } from '../db/database';

export interface CachedQuery {
  id?: number;
  key: string;
  data: unknown;
  timestamp: number;
  table: string;
}

export interface SyncQueueItem {
  id?: number;
  table: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  data: unknown;
  filter?: Record<string, unknown>;
  createdAt: number;
  retries: number;
}

class LegacyLocalDatabase {
  async getCache<T>(key: string): Promise<T | null> {
    try {
      const cached = await erpDb.syncQueue
        .where('entity_id')
        .equals(key)
        .first();
      return cached ? (cached.data as T) : null;
    } catch {
      return null;
    }
  }

  get syncQueue() {
    return erpDb.syncQueue;
  }

  get cache() {
    return {
      get: async (key: string) => {
        const cached = localStorage.getItem(`cache_${key}`);
        return cached ? JSON.parse(cached) : null;
      },
      put: async (entry: CachedQuery) => {
        try {
          localStorage.setItem(`cache_${entry.key}`, JSON.stringify(entry));
        } catch { /* noop */ }
      },
      where: (field: string) => ({
        equals: (_val: any) => ({
          delete: async () => { /* noop */ },
          toArray: async () => [],
        }),
        below: (_val: any) => ({
          toArray: async () => [],
        }),
      }),
      clear: async () => {
        const keys = Object.keys(localStorage).filter(k => k.startsWith('cache_'));
        keys.forEach(k => localStorage.removeItem(k));
      },
    };
  }
}

export const localDb = new LegacyLocalDatabase();

export async function getCachedData<T>(key: string): Promise<T | null> {
  const item = localStorage.getItem(`cache_${key}`);
  if (!item) return null;
  try {
    const parsed = JSON.parse(item);
    return parsed.data as T;
  } catch {
    return null;
  }
}

export async function setCachedData(key: string, data: unknown, table: string) {
  try {
    localStorage.setItem(`cache_${key}`, JSON.stringify({
      key, data, table, timestamp: Date.now(),
    }));
  } catch { /* noop */ }
}

export async function clearTableCache(table: string) {
  const keys = Object.keys(localStorage).filter(k =>
    k.startsWith('cache_') && localStorage.getItem(k)?.includes(`"table":"${table}"`)
  );
  keys.forEach(k => localStorage.removeItem(k));
}

export async function clearAllCache() {
  const keys = Object.keys(localStorage).filter(k => k.startsWith('cache_'));
  keys.forEach(k => localStorage.removeItem(k));
}

export async function getStaleTables(maxAge: number = 5 * 60 * 1000): Promise<string[]> {
  const cutoff = Date.now() - maxAge;
  const tables = new Set<string>();
  const keys = Object.keys(localStorage).filter(k => k.startsWith('cache_'));
  for (const key of keys) {
    try {
      const item = JSON.parse(localStorage.getItem(key) || '{}');
      if (item.timestamp && item.timestamp < cutoff && item.table) {
        tables.add(item.table);
      }
    } catch { /* skip */ }
  }
  return [...tables];
}
