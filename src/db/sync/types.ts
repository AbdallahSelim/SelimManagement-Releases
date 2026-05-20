import type { TableName } from '../types';

export type SyncDirection = 'upload' | 'download' | 'bidirectional';

export type ConflictResolutionStrategy = 
  | 'server_wins' 
  | 'client_wins' 
  | 'merge' 
  | 'manual';

export interface SyncConfig {
  enabledTables: TableName[];
  syncIntervalMs: number;
  batchSize: number;
  maxRetries: number;
  retryDelayMs: number;
  conflictStrategy: ConflictResolutionStrategy;
  financialTables: Set<TableName>;
  inventoryTables: Set<TableName>;
}

export interface SyncProgress {
  table: TableName;
  current: number;
  total: number;
  status: 'idle' | 'syncing' | 'completed' | 'error';
  error?: string;
}

export interface SyncStats {
  totalUploaded: number;
  totalDownloaded: number;
  totalConflicts: number;
  totalErrors: number;
  lastSyncTime: number | null;
  isSyncing: boolean;
}

export interface SyncEvent {
  type: 'sync_start' | 'sync_complete' | 'sync_error' | 'conflict_detected' | 'queue_processed';
  table?: TableName;
  entityId?: string;
  message?: string;
  timestamp: number;
}

export interface SyncMetadata {
  id: string;
  table: TableName;
  operation: 'insert' | 'update' | 'delete';
  data: Record<string, unknown>;
  serverVersion: number;
  localVersion: number;
  deviceId: string;
  synced: boolean;
  syncedAt: string | null;
  error: string | null;
}

export const DEFAULT_SYNC_CONFIG: SyncConfig = {
  enabledTables: [] as TableName[],
  syncIntervalMs: 30000,
  batchSize: 1000,
  maxRetries: 5,
  retryDelayMs: 5000,
  conflictStrategy: 'server_wins',
  financialTables: new Set<TableName>([
    'sales', 'sale_items', 'installments', 'installment_payments',
    'expenses', 'cash_handovers', 'journal_entries', 'journal_entry_lines',
    'chart_of_accounts', 'supplier_invoices', 'supplier_payments',
    'payroll', 'commission_calculations',
  ]),
  inventoryTables: new Set<TableName>([
    'products', 'product_stock', 'stock_transactions',
    'stock_transfers', 'stock_transfer_items', 'stock_adjustments',
    'stock_count_entries', 'stock_count_sessions',
  ]),
};
