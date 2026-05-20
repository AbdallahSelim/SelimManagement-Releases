import { db } from '../database';
import type { SyncQueueEntity, SyncLogEntity } from '../types';

export class SyncStatusRepository {
  async getPendingCount(): Promise<number> {
    return db.syncQueue.count();
  }

  async getFailedCount(): Promise<number> {
    return db.syncQueue.where('retries').above(0).count();
  }

  async getPendingByTable(): Promise<Record<string, number>> {
    const items = await db.syncQueue.toArray();
    const counts: Record<string, number> = {};
    for (const item of items) {
      counts[item.table] = (counts[item.table] || 0) + 1;
    }
    return counts;
  }

  async getRecentLogs(limit: number = 50): Promise<SyncLogEntity[]> {
    return db.syncLog
      .orderBy('created_at')
      .reverse()
      .limit(limit)
      .toArray();
  }

  async getSyncErrors(limit: number = 20): Promise<SyncLogEntity[]> {
    return db.syncLog
      .where('status')
      .equals('failed')
      .reverse()
      .limit(limit)
      .toArray();
  }

  async getConflictedRecords(): Promise<{ table: string; ids: string[] }[]> {
    const tables = Object.keys(db as any)
      .filter(key => key !== 'syncQueue' && key !== 'syncLog' && typeof (db as any)[key]?.where === 'function');

    const results: { table: string; ids: string[] }[] = [];

    for (const table of tables) {
      try {
        const records = await (db as any)[table]
          .where('sync_status')
          .equals('conflict')
          .toArray();
        if (records.length > 0) {
          results.push({
            table,
            ids: records.map((r: any) => r.id),
          });
        }
      } catch { /* table might not exist */ }
    }

    return results;
  }

  async clearSyncLogs(): Promise<void> {
    const oldLogs = await db.syncLog
      .where('created_at')
      .below(Date.now() - 7 * 24 * 60 * 60 * 1000)
      .toArray();
    for (const log of oldLogs) {
      if (log.id) await db.syncLog.delete(log.id);
    }
  }

  async getOverallHealth(): Promise<{
    pendingSync: number;
    failedSyncs: number;
    conflicts: number;
    errorsLast24h: number;
    lastSyncTime: number | null;
  }> {
    const pendingSync = await this.getPendingCount();
    const failedSyncs = await this.getFailedCount();
    const conflicts = (await this.getConflictedRecords()).reduce((sum, r) => sum + r.ids.length, 0);
    const errorsLast24h = await db.syncLog
      .where('created_at')
      .above(Date.now() - 24 * 60 * 60 * 1000)
      .filter(l => l.status === 'failed')
      .count();

    const lastSync = await db.syncLog
      .where('status')
      .equals('success')
      .reverse()
      .first();

    return {
      pendingSync,
      failedSyncs,
      conflicts,
      errorsLast24h,
      lastSyncTime: lastSync?.created_at || null,
    };
  }
}

export const syncStatusRepository = new SyncStatusRepository();
