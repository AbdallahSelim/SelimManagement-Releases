export { db, ERPDatabase } from './database';
export * from './types';
export * from './schema';

export { SyncEngine } from './sync/index';
export { CloudinaryService, cloudinaryService } from './cloudinary/index';
export { DatabaseProvider, useDatabase, useLiveQuery } from './provider';

export { BaseRepository } from './repositories/BaseRepository';
export { SaleRepository, saleRepository } from './repositories/SaleRepository';
export { ProductRepository, productRepository } from './repositories/ProductRepository';
export { StockRepository, stockRepository } from './repositories/StockRepository';
export { CustomerRepository, customerRepository } from './repositories/CustomerRepository';
export { InstallmentRepository, installmentRepository } from './repositories/InstallmentRepository';
export { SyncStatusRepository, syncStatusRepository } from './repositories/SyncStatusRepository';
export { EmployeeRepository, employeeRepository } from './repositories/EmployeeRepository';

import { SyncEngine } from './sync/index';
import { networkStatus } from '../services/networkStatus';

let syncEngineInstance: SyncEngine | null = null;

export function initializeSyncEngine(): SyncEngine {
  if (!syncEngineInstance) {
    syncEngineInstance = new SyncEngine();
    syncEngineInstance.startAutoSync();
  }
  return syncEngineInstance;
}

export function getSyncEngine(): SyncEngine | null {
  return syncEngineInstance;
}

export function isOnline(): boolean {
  return networkStatus.isOnline;
}
