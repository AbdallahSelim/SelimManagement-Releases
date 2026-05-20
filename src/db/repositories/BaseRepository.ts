import { db } from '../database';
import { createBaseEntity, markUpdated, markDeleted } from '../sync/metadata';
import { syncQueue } from '../sync/queue';
import type { TableName } from '../types';

export class BaseRepository<T extends { id: string }> {
  protected tableName: string;
  protected dbTable: any;

  constructor(tableName: TableName) {
    this.tableName = tableName;
    this.dbTable = db.table(tableName);
  }

  async findAll(options?: {
    includeDeleted?: boolean;
    filter?: Partial<T>;
    orderBy?: { field: keyof T; direction?: 'asc' | 'desc' };
    limit?: number;
    offset?: number;
  }): Promise<T[]> {
    let collection = this.dbTable.orderBy('updated_at').reverse();

    let results = await collection.toArray() as T[];

    if (!options?.includeDeleted) {
      results = results.filter((item: any) => !item.deleted_at);
    }

    if (options?.filter) {
      results = results.filter(item => {
        return Object.entries(options.filter!).every(([key, value]) => {
          return (item as any)[key] === value;
        });
      });
    }

    if (options?.orderBy) {
      const { field, direction = 'asc' } = options.orderBy;
      results.sort((a: any, b: any) => {
        const valA = a[field as string] ?? '';
        const valB = b[field as string] ?? '';
        if (direction === 'asc') return valA > valB ? 1 : -1;
        return valA < valB ? 1 : -1;
      });
    }

    if (options?.offset) {
      results = results.slice(options.offset);
    }

    if (options?.limit) {
      results = results.slice(0, options.limit);
    }

    return results;
  }

  async findById(id: string): Promise<T | undefined> {
    return this.dbTable.where('id').equals(id).first();
  }

  async findOne(filter: Partial<T>): Promise<T | undefined> {
    const results = await this.findAll({ filter, limit: 1 });
    return results[0];
  }

  async create(data: Partial<T>): Promise<T> {
    const entity = {
      ...createBaseEntity(),
      ...data,
    } as unknown as T;

    const id = await this.dbTable.add(entity);

    await syncQueue.enqueue(
      this.tableName,
      'INSERT',
      (entity as any).id,
      entity
    );

    return entity;
  }

  async update(id: string, changes: Partial<T>): Promise<T | undefined> {
    const existing = await this.findById(id);
    if (!existing) return undefined;

    const updated = markUpdated({
      ...existing,
      ...changes,
    } as any) as unknown as T;

    await this.dbTable.put(updated);

    await syncQueue.enqueue(
      this.tableName,
      'UPDATE',
      id,
      changes,
      { id }
    );

    return updated;
  }

  async softDelete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;

    const deleted = markDeleted(existing as any) as unknown as T;
    await this.dbTable.put(deleted);

    await syncQueue.enqueue(
      this.tableName,
      'DELETE',
      id,
      { id },
      { id }
    );

    return true;
  }

  async hardDelete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.dbTable.delete(id);
    await syncQueue.enqueue(this.tableName, 'DELETE', id, { id }, { id });
    return true;
  }

  async count(filter?: Partial<T>): Promise<number> {
    if (filter) {
      const results = await this.findAll({ filter });
      return results.length;
    }
    return this.dbTable.count();
  }

  async exists(id: string): Promise<boolean> {
    const item = await this.findById(id);
    return !!item;
  }

  async bulkCreate(items: Partial<T>[]): Promise<T[]> {
    const entities = items.map(item => ({
      ...createBaseEntity(),
      ...item,
    })) as unknown as T[];

    await this.dbTable.bulkAdd(entities);

    for (const entity of entities) {
      await syncQueue.enqueue(
        this.tableName,
        'INSERT',
        (entity as any).id,
        entity
      );
    }

    return entities;
  }

  async bulkUpdate(items: { id: string; changes: Partial<T> }[]): Promise<number> {
    let updated = 0;
    for (const { id, changes } of items) {
      const result = await this.update(id, changes);
      if (result) updated++;
    }
    return updated;
  }

  async findByIndex(indexName: string, value: any): Promise<T[]> {
    return this.dbTable.where(indexName).equals(value).toArray();
  }

  async query(options: {
    index?: string;
    equals?: any;
    between?: [any, any];
    above?: any;
    below?: any;
    filter?: (item: T) => boolean;
    limit?: number;
    includeDeleted?: boolean;
  }): Promise<T[]> {
    let collection: any;

    if (options.index && options.equals !== undefined) {
      collection = this.dbTable.where(options.index).equals(options.equals);
    } else if (options.index && options.between) {
      collection = this.dbTable.where(options.index).between(...options.between);
    } else if (options.index && options.above !== undefined) {
      collection = this.dbTable.where(options.index).above(options.above);
    } else if (options.index && options.below !== undefined) {
      collection = this.dbTable.where(options.index).below(options.below);
    } else {
      collection = this.dbTable.toArray();
    }

    let results = await collection.toArray() as T[];

    if (!options.includeDeleted) {
      results = results.filter((item: any) => !item.deleted_at);
    }

    if (options.filter) {
      results = results.filter(options.filter);
    }

    if (options.limit) {
      results = results.slice(0, options.limit);
    }

    return results;
  }
}
