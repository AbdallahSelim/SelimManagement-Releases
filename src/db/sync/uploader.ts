import { supabase } from '../../supabaseClient';
import { db } from '../database';
import { getDeviceId } from './metadata';
import { ConflictResolver } from './conflictResolver';
import type { SyncConfig, SyncProgress } from './types';
import type { TableName } from '../types';

const SYNC_STRIP_COLUMNS: Record<string, string[]> = {
  sales: ['branch_id'],
  sale_items: ['branch_id', 'updated_at'],
  sales_returns: ['branch_id', 'created_by'],
  stock_transactions: ['branch_id', 'updated_at'],
  purchase_notifications: ['branch_id'],
  purchases: ['branch_id'],
  purchase_deliveries: ['branch_id'],
  purchase_delivery_items: ['branch_id'],
  purchase_order_items: ['branch_id'],
  product_stock: ['branch_id'],
  customers: ['branch_id'],
  products: ['branch_id'],
  installments: ['branch_id'],
  installment_payments: ['branch_id'],
  expenses: ['branch_id'],
  expense_categories: ['branch_id'],
  cash_handovers: ['branch_id'],
  stores: ['branch_id'],
  suppliers: ['branch_id'],
  stock_count_sessions: ['branch_id'],
  stock_count_entries: ['branch_id'],
  stock_transfers: ['branch_id'],
  purchase_orders: ['branch_id'],
  commission_periods: ['branch_id', 'updated_at'],
  commission_calculations: ['branch_id'],
  journal_entries: ['branch_id'],
  journal_entry_lines: ['branch_id'],
  chart_of_accounts: ['branch_id'],
  supplier_accounts: ['branch_id'],
  supplier_invoices: ['branch_id'],
  supplier_payments: ['branch_id'],
  user_roles: ['branch_id', 'local_password_hash', 'email', 'phone', 'name', 'full_name', 'is_super_admin', 'is_hidden'],
  price_types: ['branch_id'],
  product_prices: ['branch_id'],
  company_settings: ['branch_id'],
  user_profiles: ['branch_id'],
  reconciliations: [],
  employees: ['branch_id'],
  employee_positions: ['branch_id'],
  employee_attendance: ['branch_id'],
  employee_leave_requests: ['branch_id'],
  employee_field_trips: ['branch_id'],
  employee_bonuses: ['branch_id'],
  employee_deductions: ['branch_id'],
  employee_audit_log: ['branch_id'],
  employee_performance_reviews: ['branch_id'],
  payroll: ['branch_id'],
  tasks: ['branch_id'],
  categories: ['branch_id'],
  payment_methods: ['branch_id'],
  stock_notifications: ['branch_id'],
};

const LOCAL_SYNC_COLUMNS = new Set([
  'sync_status',
  'last_synced_at',
  'device_id',
  'deleted_at',
  'version',
  'last_error',
]);

// Tables that exist only in local Dexie, not in Supabase — skip upload
const LOCAL_ONLY_TABLES = new Set([
  'return_items',
  'bulk_receives',
  'images',
  'reconciliations',
  'licenses',
  'global_settings',
]);

export class Uploader {
  private conflictResolver: ConflictResolver;
  private config: SyncConfig;
  private progress: Map<string, SyncProgress> = new Map();

  constructor(config: SyncConfig) {
    this.config = config;
    this.conflictResolver = new ConflictResolver(config);
  }

  private getSupabaseClient(table: string) {
    return supabase;
  }

  private sanitizeForRemote(tableName: string, item: Record<string, any>) {
    const cleanData = { ...item };
    for (const col of LOCAL_SYNC_COLUMNS) {
      delete cleanData[col];
    }
    for (const col of SYNC_STRIP_COLUMNS[tableName] || []) {
      delete cleanData[col];
    }
    return cleanData;
  }

  async uploadPendingChanges(
    tables: TableName[] = this.config.enabledTables,
    onProgress?: (progress: SyncProgress) => void
  ): Promise<{ uploaded: number; conflicts: number; errors: number }> {
    let uploaded = 0;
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
        const pendingCreates = await db.table(tableName)
          .where('sync_status')
          .equals('pending_create')
          .toArray();

        const pendingUpdates = await db.table(tableName)
          .where('sync_status')
          .equals('pending_update')
          .toArray();

        const pendingDeletes = await db.table(tableName)
          .where('sync_status')
          .equals('pending_delete')
          .toArray();

        const pendingItems = [...pendingCreates, ...pendingUpdates, ...pendingDeletes];
        progress.total = pendingItems.length;

        for (const item of pendingItems) {
          try {
            const client = this.getSupabaseClient(tableName);
            const cleanData = this.sanitizeForRemote(tableName, item);

            if (item.sync_status === 'pending_create') {
              const { error } = await client
                .from(tableName)
                .insert(cleanData);

              if (error) {
                if (error.code === '23505') {
                  const { data: existing } = await client
                    .from(tableName)
                    .select('*')
                    .eq('id', item.id)
                    .single();

                  if (existing) {
                    const resolved = await this.conflictResolver.resolveConflict(
                      tableName, item.id, item, existing,
                      item.version || 1, existing.version || 1
                    );

                    if (resolved.strategy === 'client_wins') {
                      await client.from(tableName).update(resolved.resolved).eq('id', item.id);
                    }

                    await db.table(tableName).put(resolved.resolved);
                    await db.syncQueue.where({ entity_id: item.id, table: tableName }).delete();
                    conflicts++;
                  } else {
                    throw error;
                  }
                } else {
                  throw error;
                }
              } else {
                await db.table(tableName).update(item.id, {
                  sync_status: 'synced',
                  last_synced_at: new Date().toISOString(),
                });
                await db.syncQueue.where({ entity_id: item.id, table: tableName }).delete();
                uploaded++;
              }
            } else if (item.sync_status === 'pending_update') {
              const filter = { id: item.id };

              const { error } = await client
                .from(tableName)
                .update(cleanData)
                .match(filter);

              if (error) {
                if (error.code === '23505') {
                  conflicts++;
                  await db.table(tableName).update(item.id, {
                    sync_status: 'conflict',
                  });
                  await db.syncQueue.where({ entity_id: item.id, table: tableName }).delete();
                } else {
                  throw error;
                }
              } else {
                await db.table(tableName).update(item.id, {
                  sync_status: 'synced',
                  last_synced_at: new Date().toISOString(),
                });
                await db.syncQueue.where({ entity_id: item.id, table: tableName }).delete();
                uploaded++;
              }
            } else if (item.sync_status === 'pending_delete') {
              const { error } = await client
                .from(tableName)
                .delete()
                .match({ id: item.id });

              if (error && error.code !== 'PGRST116') {
                throw error;
              }

              await db.table(tableName).delete(item.id);
              await db.syncQueue.where({ entity_id: item.id, table: tableName }).delete();
              uploaded++;
            }
          } catch (itemError) {
            console.error(`Upload error [${tableName}:${item.id}]:`, itemError);
            if (tableName === 'user_roles' && (itemError as any)?.code === '23503') {
              await db.table(tableName).update(item.id, {
                sync_status: 'error',
                last_error: 'User role is linked to an auth user that does not exist. Recreate this user from Users & Permissions.',
              });
              await db.syncQueue.where({ entity_id: item.id, table: tableName }).delete();
              errors++;
              continue;
            }
            // Keep original pending_* status so uploader retries on next cycle
            await db.table(tableName).update(item.id, {
              last_error: itemError instanceof Error ? itemError.message : String(itemError),
            });

            await db.syncLog.add({
              table: tableName,
              operation: item.sync_status as string,
              entity_id: item.id,
              status: 'failed',
              error_message: itemError instanceof Error ? itemError.message : String(itemError),
              created_at: Date.now(),
              server_version: 0,
              local_version: item.version || 0,
            });

            errors++;
          }

          progress.current++;
          onProgress?.({ ...progress });
        }
      } catch (tableError) {
        console.error(`Upload error for table ${tableName}:`, tableError);
        progress.status = 'error';
        progress.error = tableError instanceof Error ? tableError.message : String(tableError);
        onProgress?.({ ...progress });
      }

      if (progress.status === 'syncing') {
        progress.status = 'completed';
        onProgress?.({ ...progress });
      }
    }

    return { uploaded, conflicts, errors };
  }
}
