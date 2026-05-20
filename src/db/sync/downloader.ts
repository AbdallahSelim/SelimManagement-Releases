import { supabase } from '../../supabaseClient';
import { db } from '../database';
import { getDeviceId } from './metadata';
import { ConflictResolver } from './conflictResolver';
import type { SyncConfig, SyncProgress } from './types';
import type { TableName } from '../types';

const tableOrderColumn = new Map<TableName, string | null>();

const LOCAL_ONLY_TABLES = new Set([
  'return_items',
  'bulk_receives',
  'images',
  'reconciliations',
  'licenses',
  'global_settings',
]);

export class Downloader {
  private config: SyncConfig;
  private conflictResolver: ConflictResolver;

  constructor(config: SyncConfig) {
    this.config = config;
    this.conflictResolver = new ConflictResolver(config);
  }

  private getSupabaseClient(table: string) {
    return supabase;
  }

  async downloadRemoteChanges(
    tables: TableName[] = this.config.enabledTables,
    onProgress?: (progress: SyncProgress) => void
  ): Promise<{ downloaded: number; conflicts: number; errors: number }> {
    let downloaded = 0;
    let conflicts = 0;
    let errors = 0;

    for (const tableName of tables) {
      const progress: SyncProgress = {
        table: tableName,
        current: 0,
        total: 0,
        status: 'syncing',
      };

      if (LOCAL_ONLY_TABLES.has(tableName)) {
        progress.status = 'completed';
        onProgress?.({ ...progress });
        continue;
      }

      try {
        const client = this.getSupabaseClient(tableName);

        const cached = tableOrderColumn.get(tableName);

        if (cached === '404') {
          progress.status = 'completed';
          onProgress?.({ ...progress });
          continue;
        }

        const pageSize = this.config.batchSize;
        let offset = 0;
        let discovered = cached !== undefined;
        let pageRecords: any[] | null;

        do {
          const query = client
            .from(tableName)
            .select('*')
            .range(offset, offset + pageSize - 1);

          if (cached === 'updated_at' || cached === 'created_at') {
            query.order(cached, { ascending: false });
          }

          const result = await query;
          pageRecords = result.data;

          if (result.error && (result.error.code === '404' || result.error.code === 'PGRST205')) {
            tableOrderColumn.set(tableName, '404');
            progress.status = 'completed';
            onProgress?.({ ...progress });
            pageRecords = null;
            break;
          }

          if (result.error) {
            console.error(`Download error for ${tableName}:`, result.error);
            progress.status = 'error';
            progress.error = result.error.message;
            onProgress?.({ ...progress });
            errors++;
            pageRecords = null;
            break;
          }

          if (!discovered && pageRecords && pageRecords.length > 0) {
            const record = pageRecords[0];
            if ('updated_at' in record && record.updated_at) {
              tableOrderColumn.set(tableName, 'updated_at');
            } else if ('created_at' in record && record.created_at) {
              tableOrderColumn.set(tableName, 'created_at');
            } else {
              tableOrderColumn.set(tableName, null);
            }
            discovered = true;
          } else if (!discovered) {
            tableOrderColumn.set(tableName, null);
            discovered = true;
          }

          if (!pageRecords || pageRecords.length === 0) {
            break;
          }

          progress.total += pageRecords.length;

          for (const remoteRecord of pageRecords) {
            try {
              const existingLocal = await db.table(tableName)
                .where('id')
                .equals(remoteRecord.id)
                .first();

              if (existingLocal) {
                if (existingLocal.sync_status && 
                    existingLocal.sync_status !== 'synced') {
                  const resolved = await this.conflictResolver.resolveConflict(
                    tableName,
                    remoteRecord.id,
                    existingLocal,
                    remoteRecord,
                    existingLocal.version || 1,
                    remoteRecord.version || 1
                  );

                  if (resolved.strategy !== 'client_wins') {
                    await db.table(tableName).put({
                      ...resolved.resolved,
                      sync_status: 'synced',
                      last_synced_at: new Date().toISOString(),
                      device_id: getDeviceId(),
                    } as any);
                  }
                  await db.syncQueue.where({ entity_id: remoteRecord.id, table: tableName }).delete();
                  conflicts++;
                } else if (remoteRecord.deleted_at) {
                  await db.table(tableName).delete(remoteRecord.id);
                  downloaded++;
                } else if (!existingLocal.last_synced_at || 
                           new Date(remoteRecord.updated_at) > new Date(existingLocal.last_synced_at)) {
                  await db.table(tableName).put({
                    ...remoteRecord,
                    sync_status: 'synced',
                    last_synced_at: new Date().toISOString(),
                    device_id: getDeviceId(),
                  } as any);
                  downloaded++;
                }
              } else {
                if (remoteRecord.deleted_at) {
                  continue;
                }
                await db.table(tableName).put({
                  ...remoteRecord,
                  sync_status: 'synced',
                  last_synced_at: new Date().toISOString(),
                  device_id: getDeviceId(),
                } as any);
                downloaded++;
              }
            } catch (itemError) {
              console.error(`Download item error [${tableName}:${remoteRecord.id}]:`, itemError);
              errors++;
            }

            progress.current++;
            onProgress?.({ ...progress });
          }

          offset += pageSize;
        } while (pageRecords && pageRecords.length === pageSize);
      } catch (tableError) {
        console.error(`Download error for table ${tableName}:`, tableError);
        progress.status = 'error';
        progress.error = tableError instanceof Error ? tableError.message : String(tableError);
        onProgress?.({ ...progress });
        errors++;
      }

      if (progress.status === 'syncing') {
        progress.status = 'completed';
        onProgress?.({ ...progress });
      }
    }

    return { downloaded, conflicts, errors };
  }
}
