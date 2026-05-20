import type { SyncConfig, ConflictResolutionStrategy } from './types';
import type { TableName, SyncStatus } from '../types';
import { db } from '../database';

export interface ConflictRecord {
  table: string;
  entity_id: string;
  local_version: number;
  server_version: number;
  local_data: Record<string, unknown>;
  server_data: Record<string, unknown>;
  strategy_used: ConflictResolutionStrategy;
  resolved_at: string;
}

export class ConflictResolver {
  private config: SyncConfig;

  constructor(config: SyncConfig) {
    this.config = config;
  }

  private isFinancialTable(table: string): boolean {
    return this.config.financialTables.has(table as TableName);
  }

  private isInventoryTable(table: string): boolean {
    return this.config.inventoryTables.has(table as TableName);
  }

  async resolveConflict(
    table: string,
    entityId: string,
    localData: Record<string, unknown>,
    serverData: Record<string, unknown>,
    localVersion: number,
    serverVersion: number
  ): Promise<{
    resolved: Record<string, unknown>;
    strategy: ConflictResolutionStrategy;
  }> {
    const strategy = this.selectStrategy(table, localVersion, serverVersion);

    switch (strategy) {
      case 'server_wins':
        return this.serverWins(serverData, strategy);
      case 'client_wins':
        return this.clientWins(localData, strategy);
      case 'merge':
        return this.merge(table, localData, serverData, strategy);
      case 'manual':
        return this.manualConflict(table, entityId, localData, serverData, strategy);
      default:
        return this.serverWins(serverData, strategy);
    }
  }

  private selectStrategy(
    table: string,
    localVersion: number,
    serverVersion: number
  ): ConflictResolutionStrategy {
    if (this.isFinancialTable(table)) {
      if (serverVersion > localVersion + 1) {
        return 'manual';
      }
      if (table === 'stock_transactions' || table === 'product_stock') {
        return 'merge';
      }
      if (table === 'sales' || table === 'installments' || table === 'installment_payments') {
        return 'server_wins';
      }
      return 'server_wins';
    }

    if (this.isInventoryTable(table)) {
      return 'merge';
    }

    if (table === 'products') {
      return 'merge';
    }

    return 'server_wins';
  }

  private serverWins(
    serverData: Record<string, unknown>,
    strategy: ConflictResolutionStrategy
  ): { resolved: Record<string, unknown>; strategy: ConflictResolutionStrategy } {
    return {
      resolved: { ...serverData, sync_status: 'synced' as SyncStatus },
      strategy,
    };
  }

  private clientWins(
    localData: Record<string, unknown>,
    strategy: ConflictResolutionStrategy
  ): { resolved: Record<string, unknown>; strategy: ConflictResolutionStrategy } {
    return {
      resolved: { ...localData, sync_status: 'synced' as SyncStatus },
      strategy,
    };
  }

  private merge(
    table: string,
    localData: Record<string, unknown>,
    serverData: Record<string, unknown>,
    strategy: ConflictResolutionStrategy
  ): { resolved: Record<string, unknown>; strategy: ConflictResolutionStrategy } {
    const merged: Record<string, unknown> = {};

    const allKeys = new Set([...Object.keys(localData), ...Object.keys(serverData)]);

    for (const key of allKeys) {
      if (key === 'id' || key === 'created_at' || key === 'device_id') {
        merged[key] = localData[key] ?? serverData[key];
        continue;
      }

      if (key === 'updated_at' || key === 'version' || key === 'last_synced_at') {
        merged[key] = serverData[key] ?? localData[key];
        continue;
      }

      if (key === 'sync_status') {
        merged[key] = 'synced' as SyncStatus;
        continue;
      }

      const localVal = localData[key];
      const serverVal = serverData[key];

      if (localVal === undefined && serverVal === undefined) {
        merged[key] = null;
      } else if (localVal === undefined) {
        merged[key] = serverVal;
      } else if (serverVal === undefined) {
        merged[key] = localVal;
      } else if (typeof localVal === 'number' && typeof serverVal === 'number') {
        if (key.includes('amount') || key.includes('price') || key.includes('total') || key.includes('quantity')) {
          if (this.isFinancialTable(table) || this.isInventoryTable(table)) {
            const localNum = localVal as number;
            const serverNum = serverVal as number;
            if (key === 'stock_quantity' || key === 'quantity') {
              const diff = localNum - ((localData as any).previous_quantity || 0);
              merged[key] = serverNum + diff;
            } else {
              merged[key] = Math.max(localNum, serverNum);
            }
          } else {
            merged[key] = serverVal;
          }
        } else {
          merged[key] = serverVal;
        }
      } else if (typeof localVal === 'string' && typeof serverVal === 'string') {
        if (serverVal.length >= localVal.length) {
          merged[key] = serverVal;
        } else {
          merged[key] = localVal;
        }
      } else {
        merged[key] = serverVal;
      }
    }

    return { resolved: merged, strategy };
  }

  private manualConflict(
    table: string,
    entityId: string,
    localData: Record<string, unknown>,
    serverData: Record<string, unknown>,
    strategy: ConflictResolutionStrategy
  ): { resolved: Record<string, unknown>; strategy: ConflictResolutionStrategy } {
    const conflictEntry: ConflictRecord = {
      table,
      entity_id: entityId,
      local_version: (localData.version as number) || 0,
      server_version: (serverData.version as number) || 0,
      local_data: localData,
      server_data: serverData,
      strategy_used: strategy,
      resolved_at: new Date().toISOString(),
    };

    try {
      const existing = JSON.parse(localStorage.getItem('erp_conflicts') || '[]');
      existing.push(conflictEntry);
      if (existing.length > 100) existing.shift();
      localStorage.setItem('erp_conflicts', JSON.stringify(existing));
    } catch { /* noop */ }

    return {
      resolved: { ...serverData, sync_status: 'conflict' as SyncStatus },
      strategy,
    };
  }

  async getManualConflicts(): Promise<ConflictRecord[]> {
    try {
      return JSON.parse(localStorage.getItem('erp_conflicts') || '[]');
    } catch {
      return [];
    }
  }

  async resolveManualConflict(entityId: string, useLocal: boolean): Promise<void> {
    const conflicts = await this.getManualConflicts();
    const conflictIndex = conflicts.findIndex(c => c.entity_id === entityId);
    if (conflictIndex === -1) return;

    const conflict = conflicts[conflictIndex];
    const resolvedData = useLocal ? conflict.local_data : conflict.server_data;
    resolvedData.sync_status = 'pending_update';

    const table = db.table(conflict.table);
    await table.put(resolvedData);
    const { syncQueue } = await import('./queue');
    await syncQueue.enqueue(conflict.table, 'UPDATE', entityId, resolvedData, { id: entityId });

    conflicts.splice(conflictIndex, 1);
    localStorage.setItem('erp_conflicts', JSON.stringify(conflicts));
  }
}

export const conflictResolver = (config: SyncConfig) => new ConflictResolver(config);
