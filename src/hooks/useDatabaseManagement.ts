import { db } from '../db/database';
import { supabase } from '../supabaseClient';
import * as XLSX from 'xlsx';

export interface FixResult {
  success: boolean;
  message?: string;
  fix_name?: string;
}

export interface TableInfo {
  table_name: string;
  row_count?: number;
}

export interface BackupData {
  success: boolean;
  backup_data?: Record<string, unknown[]>;
  created_at?: string;
  version?: string;
  error?: string;
}

export interface ImportResult {
  success: boolean;
  table_name?: string;
  rows_imported?: number;
  error?: string;
}

export interface ExportResult {
  success: boolean;
  table_name?: string;
  data?: unknown[];
  row_count?: number;
  exported_at?: string;
  error?: string;
}

export interface ResetResult {
  success: boolean;
  message?: string;
  timestamp?: string;
  error?: string;
}

const TABLE_NAMES = [
  'products', 'categories', 'stores', 'customers', 'suppliers',
  'sales', 'sale_items', 'sales_returns', 'return_items',
  'installments', 'installment_payments', 'payment_methods',
  'expenses', 'expense_categories', 'cash_handovers',
  'purchase_orders', 'purchase_order_items', 'purchase_deliveries', 'purchase_delivery_items',
  'product_stock', 'stock_transactions', 'stock_transfers', 'stock_transfer_items',
  'stock_adjustments', 'stock_count_sessions', 'stock_count_entries', 'stock_notifications',
  'order_requests', 'order_request_items', 'bulk_receives',
  'employees', 'employee_positions', 'employee_attendance', 'employee_leave_requests',
  'employee_field_trips', 'employee_bonuses', 'employee_deductions',
  'employee_audit_log', 'employee_performance_reviews',
  'payroll', 'tasks', 'commission_periods', 'commission_calculations',
  'journal_entries', 'journal_entry_lines', 'chart_of_accounts',
  'supplier_accounts', 'supplier_invoices', 'supplier_payments',
  'user_roles', 'company_settings', 'purchase_notifications',
  'reconciliations', 'price_types', 'product_prices', 'images', 'user_profiles'
];

const LOCAL_ONLY_TABLES = new Set([
  'return_items',
  'bulk_receives',
  'images',
  'reconciliations',
]);

// Count rows in a Dexie table
async function countTableRows(tableName: string): Promise<number> {
  try {
    const table = db.tables.find(t => t.name === tableName);
    if (!table) return 0;
    if (table.schema.primKey.keyPath) {
      const count = await table.count();
      return count;
    }
    return 0;
  } catch {
    return 0;
  }
}

// Get all tables with row counts
export const getAllTables = async (): Promise<TableInfo[]> => {
  const tableNames = db.tables.map(t => t.name);
  const result: TableInfo[] = [];
  for (const name of tableNames) {
    result.push({ table_name: name });
  }
  return result;
};

// Get row count for each table
export const getTableStatistics = async (): Promise<TableInfo[]> => {
  const result: TableInfo[] = [];
  for (const name of TABLE_NAMES) {
    const count = await countTableRows(name);
    result.push({ table_name: name, row_count: count });
  }
  return result;
};

// Export single table data
export const exportTableData = async (tableName: string): Promise<ExportResult> => {
  try {
    const table = db.tables.find(t => t.name === tableName);
    if (!table) {
      return { success: false, error: `Table '${tableName}' not found` };
    }
    const data = await table.toArray();
    return {
      success: true,
      table_name: tableName,
      data: data as unknown[],
      row_count: data.length,
      exported_at: new Date().toISOString(),
    };
  } catch (error: any) {
    console.error('Error exporting table data:', error);
    throw error;
  }
};

// Import data into a table
export const importTableData = async (
  tableName: string,
  data: unknown[],
  truncate: boolean = false
): Promise<ImportResult> => {
  try {
    const table = db.tables.find(t => t.name === tableName);
    if (!table) {
      return { success: false, error: `Table '${tableName}' not found` };
    }

    if (truncate) {
      await table.clear();
    }

    for (const item of data) {
      await table.add(item);
    }

    return { success: true, table_name: tableName, rows_imported: data.length };
  } catch (error: any) {
    console.error('Error importing table data:', error);
    throw error;
  }
};

// Create full database backup
export const createDatabaseBackup = async (): Promise<BackupData> => {
  try {
    const backup: Record<string, unknown[]> = {};
    for (const name of TABLE_NAMES) {
      const table = db.tables.find(t => t.name === name);
      if (table) {
        try {
          const rows = await table.toArray();
          backup[name] = rows as unknown[];
        } catch {
          backup[name] = [];
        }
      }
    }
    return {
      success: true,
      backup_data: backup,
      created_at: new Date().toISOString(),
      version: '1.0.0',
    };
  } catch (error: any) {
    console.error('Error creating backup:', error);
    throw error;
  }
};

// Reset all transaction data
export const resetTransactionData = async (): Promise<ResetResult> => {
  try {
    const transactionTables = [
      'sales', 'sale_items', 'sales_returns', 'return_items',
      'installments', 'installment_payments', 'expenses',
      'cash_handovers', 'stock_transactions'
    ];
    for (const name of transactionTables) {
      const table = db.tables.find(t => t.name === name);
      if (table) {
        await table.clear();
      }
    }
    return {
      success: true,
      message: 'Transaction data reset successfully',
      timestamp: new Date().toISOString(),
    };
  } catch (error: any) {
    console.error('Error resetting transaction data:', error);
    throw error;
  }
};

// Full database reset (deletes EVERYTHING)
export const resetFullDatabase = async (target: 'local' | 'remote' | 'both' = 'local'): Promise<ResetResult> => {
  try {
    // Pause sync to prevent downloader from re-downloading cleared data
    const { getSharedSyncEngine } = await import('../db/sync/index');
    const syncEngine = getSharedSyncEngine();
    syncEngine.pauseSync();

    if (target === 'local' || target === 'both') {
      for (const table of db.tables) {
        try { await table.clear(); } catch { /* skip */ }
      }
      try { await db.syncQueue.clear(); } catch { /* skip */ }
      try { await db.syncLog.clear(); } catch { /* skip */ }
    }

    let remoteFailedTables: string[] = [];

    if (target === 'remote' || target === 'both') {
      // Delete in reverse order to avoid foreign key constraints
      const reversedTables = [...TABLE_NAMES].reverse().filter(name => !LOCAL_ONLY_TABLES.has(name));
      const failedTables: string[] = [];
      
      // First pass
      for (const name of reversedTables) {
        try {
          const { error } = await supabase.from(name).delete().not('id', 'is', null);
          if (error) {
            console.warn(`Failed to clear remote table ${name}:`, error);
            failedTables.push(name);
          }
        } catch (e) {
          console.warn(`Error clearing remote table ${name}:`, e);
          failedTables.push(name);
        }
      }
      
      // Second pass: retry failed tables (FK dependencies may have been resolved)
      if (failedTables.length > 0) {
        console.log(`Retrying ${failedTables.length} failed tables...`);
        for (const name of failedTables) {
          try {
            const { error } = await supabase.from(name).delete().not('id', 'is', null);
            if (error) {
              console.warn(`Retry failed for ${name}:`, error);
              remoteFailedTables.push(name);
            }
          } catch (e) {
            console.warn(`Retry error for ${name}:`, e);
            remoteFailedTables.push(name);
          }
        }
      }
    }

    if (remoteFailedTables.length > 0) {
      return {
        success: false,
        error: `Remote reset failed for: ${[...new Set(remoteFailedTables)].join(', ')}. Local data was cleared, but sync is still paused to prevent those rows from coming back.`,
        timestamp: new Date().toISOString(),
      };
    }

    if (target === 'both') {
      for (const table of db.tables) {
        try { await table.clear(); } catch { /* skip */ }
      }
    }

    syncEngine.resumeSync();
    syncEngine.startAutoSync();

    return {
      success: true,
      message: `Database fully reset (${target})`,
      timestamp: new Date().toISOString(),
    };
  } catch (error: any) {
    console.error('Error resetting full database:', error);
    // Resume sync even on error
    try {
      const { getSharedSyncEngine } = await import('../db/sync/index');
      getSharedSyncEngine().resumeSync();
    } catch { /* skip */ }
    throw error;
  }
};

// Download backup as JSON file
export const downloadBackup = (backupData: BackupData, filename?: string): void => {
  const timestamp = new Date().toISOString().slice(0, 10);
  const defaultFilename = `erp-backup-${timestamp}.json`;
  
  const blob = new Blob([JSON.stringify(backupData.backup_data, null, 2)], {
    type: 'application/json'
  });
  
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || defaultFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// Export table to JSON file
export const downloadTableExport = (data: unknown[], tableName: string): void => {
  const timestamp = new Date().toISOString().slice(0, 10);
  const filename = `${tableName}-export-${timestamp}.json`;
  
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json'
  });
  
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// Import JSON file
export const importJsonFile = (): Promise<unknown[]> => {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) {
        reject(new Error('No file selected'));
        return;
      }
      
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const data = JSON.parse(event.target?.result as string);
          resolve(data);
        } catch (error) {
          reject(new Error('Invalid JSON file'));
        }
      };
      reader.onerror = () => reject(new Error('Error reading file'));
      reader.readAsText(file);
    };
    
    input.click();
  });
};

// Export data to Excel file
export const exportToExcel = (data: unknown[], tableName: string, sheetName?: string): void => {
  const timestamp = new Date().toISOString().slice(0, 10);
  const filename = `${tableName}-export-${timestamp}`;
  const name = sheetName || tableName;
  
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(data as Record<string, unknown>[]);
  
  const colWidths: { wch: number }[] = [];
  if (data.length > 0) {
    const firstRow = data[0] as Record<string, unknown>;
    Object.keys(firstRow).forEach(key => {
      const maxLength = Math.max(
        key.length,
        ...(data as Record<string, unknown>[]).map(row => 
          String(row[key] || '').length
        )
      );
      colWidths.push({ wch: Math.min(maxLength + 2, 50) });
    });
  }
  worksheet['!cols'] = colWidths;
  
  XLSX.utils.book_append_sheet(workbook, worksheet, name);
  XLSX.writeFile(workbook, `${filename}.xlsx`);
};

// Export full backup to Excel (one sheet per table)
export const exportFullBackupToExcel = (backupData: Record<string, unknown[]>, filename?: string): void => {
  const timestamp = new Date().toISOString().slice(0, 10);
  const defaultFilename = `erp-backup-${timestamp}.xlsx`;
  
  const workbook = XLSX.utils.book_new();
  
  Object.entries(backupData).forEach(([tableName, tableData]) => {
    if (tableData && tableData.length > 0) {
      const worksheet = XLSX.utils.json_to_sheet(tableData as Record<string, unknown>[]);
      
      const colWidths: { wch: number }[] = [];
      const firstRow = tableData[0] as Record<string, unknown>;
      if (firstRow) {
        Object.keys(firstRow).forEach(key => {
          const maxLength = Math.max(
            key.length,
      ...(tableData as Record<string, unknown>[]).map((row) =>
        String(row[key] || '').length
      )
          );
          colWidths.push({ wch: Math.min(maxLength + 2, 50) });
        });
      }
      worksheet['!cols'] = colWidths;
      
      const safeSheetName = tableName.slice(0, 31).replace(/[\\/\[\]*?:]/g, '_');
      XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);
    }
  });
  
  XLSX.writeFile(workbook, filename || defaultFilename);
};

// Import Excel file
export const importExcelFile = (): Promise<unknown[]> => {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls';
    
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) {
        reject(new Error('No file selected'));
        return;
      }
      
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const data = new Uint8Array(event.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });
          
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          
          const jsonData = XLSX.utils.sheet_to_json(worksheet);
          resolve(jsonData);
        } catch (error) {
          reject(new Error('Invalid Excel file'));
        }
      };
      reader.onerror = () => reject(new Error('Error reading file'));
      reader.readAsArrayBuffer(file);
    };
    
    input.click();
  });
};

// Apply database fix by name (no-op in local-first mode - fixes are pre-applied to schema)
export const applyDatabaseFix = async (fixName: string): Promise<FixResult> => {
  return { success: true, message: 'No SQL fixes needed in local-first mode', fix_name: fixName };
};

// Export data to CSV file
export const exportToCSV = (data: unknown[], tableName: string): void => {
const timestamp = new Date().toISOString().slice(0, 10);
const filename = `${tableName}-export-${timestamp}.csv`;

if (data.length === 0) {
const blob = new Blob([''], { type: 'text/csv' });
const url = URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = url;
link.download = filename;
document.body.appendChild(link);
link.click();
document.body.removeChild(link);
URL.revokeObjectURL(url);
return;
}

const firstRow = data[0] as Record<string, unknown>;
const headers = Object.keys(firstRow);

const csvContent = [
headers.join(','),
...data.map(row => {
const rowData = headers.map(header => {
const value = (row as Record<string, unknown>)[header];
if (value === null || value === undefined) return '';
const strValue = String(value);
if (strValue.includes(',') || strValue.includes('\n') || strValue.includes('"')) {
return `"${strValue.replace(/"/g, '""')}"`;
}
return strValue;
});
return rowData.join(',');
})
].join('\n');

const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
const url = URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = url;
link.download = filename;
document.body.appendChild(link);
link.click();
document.body.removeChild(link);
URL.revokeObjectURL(url);
};

// Export full backup to CSV (separate file per table)
export const exportFullBackupToCSV = (backupData: Record<string, unknown[]>, filenameBase?: string): void => {
const timestamp = new Date().toISOString().slice(0, 10);

Object.entries(backupData).forEach(([tableName, tableData]) => {
if (tableData && tableData.length > 0) {
const safeTableName = tableName.replace(/[^a-zA-Z0-9]/g, '_');
const filename = `${safeTableName}-${timestamp}.csv`;

const firstRow = tableData[0] as Record<string, unknown>;
const headers = Object.keys(firstRow);

const csvContent = [
headers.join(','),
...tableData.map(row => {
const rowData = headers.map(header => {
const value = (row as Record<string, unknown>)[header];
if (value === null || value === undefined) return '';
const strValue = String(value);
if (strValue.includes(',') || strValue.includes('\n') || strValue.includes('"')) {
return `"${strValue.replace(/"/g, '""')}"`;
}
return strValue;
});
return rowData.join(',');
})
].join('\n');

const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
const url = URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = url;
link.download = filename;
document.body.appendChild(link);
link.click();
document.body.removeChild(link);
URL.revokeObjectURL(url);
}
});
};

// Import backup JSON file (for restoring full backup)
export const importBackupFile = (): Promise<Record<string, unknown[]>> => {
return new Promise((resolve, reject) => {
const input = document.createElement('input');
input.type = 'file';
input.accept = '.json';

input.onchange = (e) => {
const file = (e.target as HTMLInputElement).files?.[0];
if (!file) {
reject(new Error('No file selected'));
return;
}

const reader = new FileReader();
reader.onload = (event) => {
try {
const data = JSON.parse(event.target?.result as string);

if (!data || typeof data !== 'object') {
reject(new Error('Invalid backup file format'));
return;
}

resolve(data as Record<string, unknown[]>);
} catch (error) {
reject(new Error('Invalid JSON file'));
}
};
reader.onerror = () => reject(new Error('Error reading file'));
reader.readAsText(file);
};

input.click();
});
};

// Restore backup to database
export const restoreDatabaseBackup = async (backupData: Record<string, unknown[]>): Promise<{ success: boolean; message: string }> => {
const results: string[] = [];
const errors: string[] = [];

for (const [tableName, tableData] of Object.entries(backupData)) {
try {
if (!Array.isArray(tableData)) continue;

const table = db.tables.find(t => t.name === tableName);
if (!table) {
errors.push(`${tableName}: table not found`);
continue;
}

await table.clear();

const batchSize = 100;
for (let i = 0; i < tableData.length; i += batchSize) {
const batch = tableData.slice(i, i + batchSize);
try {
for (const item of batch) {
await table.add(item);
}
console.log(`Restored ${batch.length} rows to ${tableName}`);
} catch (err: any) {
errors.push(`${tableName}: ${err.message}`);
}
}
results.push(`${tableName}: ${tableData.length} rows`);
} catch (err: any) {
errors.push(`${tableName}: ${err.message}`);
}
}

if (errors.length > 0) {
return {
success: false,
message: `Restored with errors: ${errors.join('; ')}`
};
}

return {
success: true,
message: `Successfully restored: ${results.join('; ')}`
};
};

// Prune old synced data to free up local storage space
export const pruneOldData = async (monthsToKeep: number = 6): Promise<{ success: boolean; message: string }> => {
  try {
    const cutoffDate = new Date();
    cutoffDate.setMonth(cutoffDate.getMonth() - monthsToKeep);
    const cutoffStr = cutoffDate.toISOString();

    const transactionTables = ['sales', 'sale_items', 'sales_returns', 'return_items', 'installments', 'installment_payments', 'expenses', 'cash_handovers', 'stock_transactions', 'journal_entries', 'journal_entry_lines'];
    
    let totalDeleted = 0;

    for (const name of transactionTables) {
      const table = db.tables.find(t => t.name === name);
      if (table) {
        const oldRecords = await table.filter((item: any) => 
          item.sync_status === 'synced' && item.created_at && item.created_at < cutoffStr
        ).primaryKeys();
        
        if (oldRecords.length > 0) {
          await table.bulkDelete(oldRecords as any[]);
          totalDeleted += oldRecords.length;
        }
      }
    }
    
    return { success: true, message: `Successfully pruned ${totalDeleted} old synced records.` };
  } catch (error: any) {
    console.error('Error pruning data:', error);
    return { success: false, message: error.message || 'Error pruning data' };
  }
};
