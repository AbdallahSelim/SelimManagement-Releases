import { db } from '../db/database';
import { syncQueue as engSyncQueue } from '../db/sync/queue';
import { networkStatus } from './networkStatus';

export type SyncOperation = 'INSERT' | 'UPDATE' | 'DELETE';

export async function addToSyncQueue(
  table: string,
  operation: SyncOperation,
  data: unknown,
  filter?: Record<string, unknown>
) {
  const entityId = (data as any)?.id || filter?.id || `batch_${Date.now()}`;

  await engSyncQueue.enqueue(
    table,
    operation,
    String(entityId),
    data,
    filter,
    operation === 'INSERT' ? 1 : 0
  );

  if (networkStatus.isOnline) {
    try {
      const { processSyncQueue } = await import('./syncQueue');
      processSyncQueue();
    } catch { /* lazy load */ }
  }
}

export async function processSyncQueue(): Promise<{ success: number; failed: number }> {
  if (!networkStatus.isOnline) return { success: 0, failed: 0 };

  const items = await engSyncQueue.dequeue(50);
  let success = 0;
  let failed = 0;

  for (const item of items) {
    try {
      const { supabase } = await import('../supabaseClient');
      const client = supabase;

      if (item.operation === 'INSERT') {
        const { error } = await client.from(item.table).insert(item.data);
        if (error) throw error;
      } else if (item.operation === 'UPDATE') {
        const { error } = await client.from(item.table).update(item.data).match(item.filter);
        if (error) throw error;
      } else if (item.operation === 'DELETE') {
        const { error } = await client.from(item.table).delete().match(item.filter);
        if (error) throw error;
      }

      await engSyncQueue.remove(item.id!);
      success++;
    } catch (err) {
      console.error(`Sync failed for ${item.table} ${item.operation}:`, err);
      await engSyncQueue.markFailed(
        item.id!,
        err instanceof Error ? err.message : String(err)
      );
      failed++;
    }
  }

  return { success, failed };
}

export async function getSyncQueueSize(): Promise<number> {
  return engSyncQueue.size();
}

export async function clearSyncQueue() {
  await engSyncQueue.clear();
}
