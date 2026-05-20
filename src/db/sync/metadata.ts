function generateUUID(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
}

let deviceId: string | null = null;

export function getDeviceId(): string {
  if (deviceId) return deviceId;
  try {
    let stored = localStorage.getItem('erp_device_id');
    if (!stored) {
      stored = generateUUID();
      localStorage.setItem('erp_device_id', stored);
    }
    deviceId = stored;
  } catch {
    if (!deviceId) deviceId = generateUUID();
  }
  return deviceId;
}

export function generateId(): string {
  return generateUUID();
}

export function nowISO(): string {
  return new Date().toISOString();
}

export function createBaseEntity(overrides?: Partial<{
  branch_id: string | null;
  [key: string]: unknown;
}>): {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: null;
  sync_status: 'pending_create';
  device_id: string;
  branch_id: string | null;
  version: number;
  last_synced_at: null;
} {
  return {
    id: generateId(),
    created_at: nowISO(),
    updated_at: nowISO(),
    deleted_at: null,
    sync_status: 'pending_create',
    device_id: getDeviceId(),
    branch_id: overrides?.branch_id ?? null,
    version: 1,
    last_synced_at: null,
  };
}

export function markUpdated<T extends { updated_at: string; sync_status: string; version: number }>(entity: T): T {
  return {
    ...entity,
    updated_at: nowISO(),
    sync_status: 'pending_update' as any,
    version: entity.version + 1,
  };
}

export function markDeleted<T extends { deleted_at: string | null; updated_at: string; sync_status: string; version: number }>(entity: T): T {
  return {
    ...entity,
    deleted_at: nowISO(),
    updated_at: nowISO(),
    sync_status: 'pending_delete' as any,
    version: entity.version + 1,
  };
}

export function markSynced<T extends { sync_status: string; last_synced_at: string | null; version: number }>(entity: T): T {
  return {
    ...entity,
    sync_status: 'synced' as any,
    last_synced_at: nowISO(),
  };
}

export function isEntitySynced(entity: { sync_status?: string }): boolean {
  return entity?.sync_status === 'synced';
}

export function isEntityPending(entity: { sync_status?: string }): boolean {
  return entity?.sync_status === 'pending_create' || 
         entity?.sync_status === 'pending_update' || 
         entity?.sync_status === 'pending_delete';
}

export function getFullTableName(table: string): string {
  return table;
}
