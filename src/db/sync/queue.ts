import { db } from '../database';
import { getDeviceId, generateId, nowISO } from './metadata';
import type { SyncQueueEntity } from '../types';

type QueueOperation = SyncQueueEntity['operation'] | 'insert' | 'update' | 'delete' | 'create';

function normalizeOperation(operation: QueueOperation): SyncQueueEntity['operation'] {
  switch (operation) {
    case 'insert':
    case 'create':
      return 'INSERT';
    case 'update':
      return 'UPDATE';
    case 'delete':
      return 'DELETE';
    default:
      return operation;
  }
}

export class SyncQueue {
  async enqueue(
    table: string,
    operation: QueueOperation,
    entityId: string,
    data: unknown,
    filter?: Record<string, unknown>,
    priority: number = 0
  ): Promise<number> {
    const normalizedOperation = normalizeOperation(operation);

    return db.syncQueue.add({
      table,
      operation: normalizedOperation,
      entity_id: entityId,
      data,
      filter: filter || {},
      priority,
      created_at: Date.now(),
      retries: 0,
      max_retries: 10,
      last_error: '',
    });
  }

  async dequeue(batchSize: number = 50): Promise<SyncQueueEntity[]> {
    const items = await db.syncQueue
      .orderBy('priority')
      .reverse()
      .sortBy('created_at');

    return items.slice(0, batchSize);
  }

  async remove(id: number): Promise<void> {
    await db.syncQueue.delete(id);
  }

  async markFailed(id: number, error: string): Promise<void> {
    const item = await db.syncQueue.get(id);
    if (!item) return;

    const newRetries = item.retries + 1;
    if (newRetries >= item.max_retries) {
      await db.syncQueue.delete(id);
      await db.syncLog.add({
        table: item.table,
        operation: item.operation,
        entity_id: item.entity_id,
        status: 'failed',
        error_message: `Max retries exceeded: ${error}`,
        created_at: Date.now(),
        server_version: 0,
        local_version: 0,
      });
    } else {
      await db.syncQueue.update(id, {
        retries: newRetries,
        last_error: error,
      });
    }
  }

  async size(): Promise<number> {
    return db.syncQueue.count();
  }

  async clear(): Promise<void> {
    await db.syncQueue.clear();
  }

  async getPendingByTable(): Promise<Record<string, number>> {
    const items = await db.syncQueue.toArray();
    const counts: Record<string, number> = {};
    for (const item of items) {
      counts[item.table] = (counts[item.table] || 0) + 1;
    }
    return counts;
  }

  async retryFailed(maxRetries: number = 5): Promise<number> {
    const failed = await db.syncQueue
      .where('retries')
      .below(maxRetries)
      .toArray();

    return failed.length;
  }

  async getFailedCount(): Promise<number> {
    return db.syncQueue
      .where('retries')
      .above(0)
      .count();
  }
}

export const syncQueue = new SyncQueue();
