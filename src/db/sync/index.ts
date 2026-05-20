import { supabase } from '../../supabaseClient';
import { Uploader } from './uploader';
import { Downloader } from './downloader';
import { SyncQueue } from './queue';
import { networkStatus } from '../../services/networkStatus';
import { db } from '../database';
import { TABLES } from '../types';
import { DEFAULT_SYNC_CONFIG } from './types';
import type { SyncConfig, SyncStats, SyncEvent, SyncProgress } from './types';
import type { TableName } from '../types';

type SyncEventCallback = (event: SyncEvent) => void;

export class SyncEngine {
  private uploader: Uploader;
  private downloader: Downloader;
  private queue: SyncQueue;
  private config: SyncConfig;
  private stats: SyncStats;
  private autoSyncTimer: ReturnType<typeof setInterval> | null = null;
  private isSyncing: boolean = false;
  private isPaused: boolean = false;
  private listeners: Set<SyncEventCallback> = new Set();
  private progressListeners: Set<(progress: SyncProgress) => void> = new Set();

  constructor(config?: Partial<SyncConfig>) {
    this.config = {
      ...DEFAULT_SYNC_CONFIG,
      enabledTables: Object.values(TABLES) as TableName[],
      ...config,
    };
    this.uploader = new Uploader(this.config);
    this.downloader = new Downloader(this.config);
    this.queue = new SyncQueue();
    this.stats = {
      totalUploaded: 0,
      totalDownloaded: 0,
      totalConflicts: 0,
      totalErrors: 0,
      lastSyncTime: null,
      isSyncing: false,
    };
  }

  private emit(event: SyncEvent) {
    this.listeners.forEach(cb => cb(event));
  }

  private emitProgress(progress: SyncProgress) {
    this.progressListeners.forEach(cb => cb(progress));
  }

  subscribe(callback: SyncEventCallback): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  subscribeProgress(callback: (progress: SyncProgress) => void): () => void {
    this.progressListeners.add(callback);
    return () => this.progressListeners.delete(callback);
  }

  getStats(): SyncStats {
    return { ...this.stats };
  }

  getQueue(): SyncQueue {
    return this.queue;
  }

  async syncAll(): Promise<{
    uploaded: number;
    downloaded: number;
    conflicts: number;
    errors: number;
  }> {
    if (this.isSyncing || this.isPaused) {
      return { uploaded: 0, downloaded: 0, conflicts: 0, errors: 0 };
    }

    if (!networkStatus.isOnline) {
      return { uploaded: 0, downloaded: 0, conflicts: 0, errors: 0 };
    }

    this.isSyncing = true;
    this.stats.isSyncing = true;
    this.emit({ type: 'sync_start', timestamp: Date.now() });

    try {
      this.emit({ type: 'sync_start', message: 'Starting upload...', timestamp: Date.now() });

      const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
        Promise.race([
          promise,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Sync timeout')), ms)),
        ]);

      const uploadResult = await withTimeout(
        this.uploader.uploadPendingChanges(
          this.config.enabledTables,
          (progress) => this.emitProgress(progress)
        ),
        60000
      );

      this.stats.totalUploaded += uploadResult.uploaded;
      this.stats.totalConflicts += uploadResult.conflicts;
      this.stats.totalErrors += uploadResult.errors;

      if (uploadResult.errors > 0) {
        this.emit({
          type: 'sync_error',
          message: `Upload errors: ${uploadResult.errors}`,
          timestamp: Date.now(),
        });
      }

      this.emit({ type: 'sync_start', message: 'Starting download...', timestamp: Date.now() });

      const downloadResult = await withTimeout(
        this.downloader.downloadRemoteChanges(
          this.config.enabledTables,
          (progress) => this.emitProgress(progress)
        ),
        60000
      );

      this.stats.totalDownloaded += downloadResult.downloaded;
      this.stats.totalConflicts += downloadResult.conflicts;
      this.stats.totalErrors += downloadResult.errors;

      if (downloadResult.errors > 0) {
        this.emit({
          type: 'sync_error',
          message: `Download errors: ${downloadResult.errors}`,
          timestamp: Date.now(),
        });
      }

      const totalConflicts = uploadResult.conflicts + downloadResult.conflicts;

      this.stats.lastSyncTime = Date.now();
      this.emit({
        type: 'sync_complete',
        message: `Uploaded: ${uploadResult.uploaded}, Downloaded: ${downloadResult.downloaded}, Conflicts: ${totalConflicts}`,
        timestamp: Date.now(),
      });

      if (totalConflicts > 0) {
        this.emit({
          type: 'conflict_detected',
          message: `${totalConflicts} conflict(s) detected`,
          timestamp: Date.now(),
        });
      }

      return {
        uploaded: uploadResult.uploaded,
        downloaded: downloadResult.downloaded,
        conflicts: totalConflicts,
        errors: uploadResult.errors + downloadResult.errors,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.stats.totalErrors++;
      this.emit({ type: 'sync_error', message, timestamp: Date.now() });
      return { uploaded: 0, downloaded: 0, conflicts: 0, errors: 1 };
    } finally {
      this.isSyncing = false;
      this.stats.isSyncing = false;
    }
  }

  async processQueue(): Promise<{ success: number; failed: number }> {
    if (!networkStatus.isOnline) return { success: 0, failed: 0 };

    const items = await this.queue.dequeue(this.config.batchSize);
    let success = 0;
    let failed = 0;

    for (const item of items) {
      try {
        const client = supabase;

        let result;
        switch (item.operation) {
          case 'INSERT':
            result = await client.from(item.table).insert(item.data);
            break;
          case 'UPDATE':
            result = await client.from(item.table).update(item.data).match(item.filter);
            break;
          case 'DELETE':
            result = await client.from(item.table).delete().match(item.filter);
            break;
        }

        if (result?.error) throw result.error;
        await this.queue.remove(item.id!);
        success++;
      } catch (error) {
        await this.queue.markFailed(
          item.id!,
          error instanceof Error ? error.message : String(error)
        );
        failed++;
      }
    }

    this.emit({
      type: 'queue_processed',
      message: `Processed: ${success} success, ${failed} failed`,
      timestamp: Date.now(),
    });

    return { success, failed };
  }

  startAutoSync(intervalMs?: number): void {
    this.stopAutoSync();
    const ms = intervalMs ?? this.config.syncIntervalMs;

    this.autoSyncTimer = setInterval(async () => {
      if (networkStatus.isOnline && !this.isSyncing) {
        await this.syncAll();
      }
    }, ms);
  }

  stopAutoSync(): void {
    if (this.autoSyncTimer) {
      clearInterval(this.autoSyncTimer);
      this.autoSyncTimer = null;
    }
  }

  async forceSyncNow(): Promise<ReturnType<SyncEngine['syncAll']>> {
    if (this.isSyncing) {
      return { uploaded: 0, downloaded: 0, conflicts: 0, errors: 0 };
    }
    return this.syncAll();
  }

  async getPendingCount(): Promise<number> {
    return this.queue.size();
  }

  async getSyncStatus(): Promise<{
    isOnline: boolean;
    isSyncing: boolean;
    pendingCount: number;
    lastSyncTime: Date | null;
    stats: SyncStats;
  }> {
    return {
      isOnline: networkStatus.isOnline,
      isSyncing: this.isSyncing,
      pendingCount: await this.queue.size(),
      lastSyncTime: this.stats.lastSyncTime ? new Date(this.stats.lastSyncTime) : null,
      stats: this.getStats(),
    };
  }

  pauseSync(): void {
    this.isPaused = true;
    this.stopAutoSync();
  }

  resumeSync(): void {
    this.isPaused = false;
  }

  destroy(): void {
    this.stopAutoSync();
    this.listeners.clear();
    this.progressListeners.clear();
  }
}

let sharedSyncEngine: SyncEngine | null = null;

export function getSharedSyncEngine(config?: Partial<SyncConfig>): SyncEngine {
  if (!sharedSyncEngine) {
    sharedSyncEngine = new SyncEngine(config);
  }
  return sharedSyncEngine;
}
