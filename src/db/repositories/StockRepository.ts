import { BaseRepository } from './BaseRepository';
import { db } from '../database';
import { TABLES } from '../types';
import type {
  ProductStockEntity, StockTransactionEntity, StockTransferEntity,
  StockTransferItemEntity, StockAdjustmentEntity, StockCountSessionEntity,
  StockCountEntryEntity, StockNotificationEntity, OrderRequestEntity,
  OrderRequestItemEntity, BulkReceiveEntity,
} from '../types';

export class StockRepository extends BaseRepository<ProductStockEntity> {
  private transactionRepo: BaseRepository<StockTransactionEntity>;
  private transferRepo: BaseRepository<StockTransferEntity>;
  private transferItemRepo: BaseRepository<StockTransferItemEntity>;
  private adjustmentRepo: BaseRepository<StockAdjustmentEntity>;
  private countSessionRepo: BaseRepository<StockCountSessionEntity>;
  private countEntryRepo: BaseRepository<StockCountEntryEntity>;
  private notificationRepo: BaseRepository<StockNotificationEntity>;
  private orderRequestRepo: BaseRepository<OrderRequestEntity>;
  private orderRequestItemRepo: BaseRepository<OrderRequestItemEntity>;
  private bulkReceiveRepo: BaseRepository<BulkReceiveEntity>;

  constructor() {
    super(TABLES.PRODUCT_STOCK as any);
    this.transactionRepo = new BaseRepository<StockTransactionEntity>(TABLES.STOCK_TRANSACTIONS as any);
    this.transferRepo = new BaseRepository<StockTransferEntity>(TABLES.STOCK_TRANSFERS as any);
    this.transferItemRepo = new BaseRepository<StockTransferItemEntity>(TABLES.STOCK_TRANSFER_ITEMS as any);
    this.adjustmentRepo = new BaseRepository<StockAdjustmentEntity>(TABLES.STOCK_ADJUSTMENTS as any);
    this.countSessionRepo = new BaseRepository<StockCountSessionEntity>(TABLES.STOCK_COUNT_SESSIONS as any);
    this.countEntryRepo = new BaseRepository<StockCountEntryEntity>(TABLES.STOCK_COUNT_ENTRIES as any);
    this.notificationRepo = new BaseRepository<StockNotificationEntity>(TABLES.STOCK_NOTIFICATIONS as any);
    this.orderRequestRepo = new BaseRepository<OrderRequestEntity>(TABLES.ORDER_REQUESTS as any);
    this.orderRequestItemRepo = new BaseRepository<OrderRequestItemEntity>(TABLES.ORDER_REQUEST_ITEMS as any);
    this.bulkReceiveRepo = new BaseRepository<BulkReceiveEntity>(TABLES.BULK_RECEIVES as any);
  }

  async getStoreStock(storeId: string): Promise<ProductStockEntity[]> {
    return this.findAll({ filter: { store_id: storeId } as any });
  }

  async getProductStock(productId: string, storeId: string): Promise<ProductStockEntity | undefined> {
    const stocks = await this.query({
      index: 'product_id+store_id',
      equals: [productId, storeId],
      limit: 1,
    });
    return stocks[0] as ProductStockEntity | undefined;
  }

  async getTransactions(
    productId?: string,
    storeId?: string,
    options?: { limit?: number; offset?: number; type?: string }
  ): Promise<StockTransactionEntity[]> {
    let filter: any = {};
    if (productId) filter.product_id = productId;
    if (storeId) filter.store_id = storeId;
    if (options?.type) filter.transaction_type = options.type;

    return this.transactionRepo.findAll({
      filter,
      orderBy: { field: 'created_at', direction: 'desc' },
      limit: options?.limit,
      offset: options?.offset,
    }) as Promise<StockTransactionEntity[]>;
  }

  async createTransaction(data: Partial<StockTransactionEntity>): Promise<StockTransactionEntity> {
    return this.transactionRepo.create(data as any) as Promise<StockTransactionEntity>;
  }

  async createTransfer(params: {
    fromStoreId: string;
    toStoreId: string;
    items: Array<{ product_id: string; product_name: string; quantity: number }>;
    notes?: string;
    createdBy?: string;
  }): Promise<StockTransferEntity> {
    const transfer = await this.transferRepo.create({
      transfer_number: `TRF-${Date.now()}`,
      from_store_id: params.fromStoreId,
      to_store_id: params.toStoreId,
      status: 'pending',
      notes: params.notes || '',
      completed_at: '',
      reviewed_by: null,
      reviewed_at: '',
      review_notes: '',
    } as any) as StockTransferEntity;

    const items = params.items.map(item => ({
      transfer_id: transfer.id,
      product_id: item.product_id,
      product_name: item.product_name,
      quantity: item.quantity,
      notes: '',
    })) as StockTransferItemEntity[];

    await this.transferItemRepo.bulkCreate(items as any);

    return transfer;
  }

  async completeTransfer(transferId: string, completedBy?: string): Promise<{ success: boolean; error?: string }> {
    const transfer = await this.transferRepo.findById(transferId);
    if (!transfer) return { success: false, error: 'Transfer not found' };

    const items = await this.transferItemRepo.findByIndex('transfer_id', transferId) as StockTransferItemEntity[];

    for (const item of items) {
      const result = await this.transferStock(
        item.product_id,
        transfer.from_store_id!,
        transfer.to_store_id!,
        item.quantity,
        `Transfer: ${transfer.transfer_number}`,
        completedBy
      );
      if (!result.success) return result;
    }

    await this.transferRepo.update(transferId, {
      status: 'completed',
      completed_at: new Date().toISOString(),
      reviewed_by: completedBy || null,
    } as any);

    return { success: true };
  }

  private async transferStock(
    productId: string,
    fromStoreId: string,
    toStoreId: string,
    quantity: number,
    reference: string,
    createdBy?: string
  ): Promise<{ success: boolean; error?: string }> {
    const fromStock = await this.getProductStock(productId, fromStoreId);
    if (!fromStock || fromStock.stock_quantity < quantity) {
      return { success: false, error: `Insufficient stock for product ${productId}` };
    }

    await this.update(fromStock.id, { stock_quantity: fromStock.stock_quantity - quantity } as any);

    const toStock = await this.getProductStock(productId, toStoreId);
    if (toStock) {
      await this.update(toStock.id, { stock_quantity: toStock.stock_quantity + quantity } as any);
    } else {
      await this.create({
        product_id: productId,
        store_id: toStoreId,
        stock_quantity: quantity,
      } as any);
    }

    await this.transactionRepo.create({
      product_id: productId,
      store_id: fromStoreId,
      transaction_type: 'transfer_out',
      quantity: -quantity,
      previous_quantity: fromStock.stock_quantity,
      new_quantity: fromStock.stock_quantity - quantity,
      unit_cost: 0,
      total_cost: 0,
      reference_number: reference,
      supplier_name: '',
      notes: `Transfer out: ${reference}`,
      created_by: createdBy || null,
    } as any);

    await this.transactionRepo.create({
      product_id: productId,
      store_id: toStoreId,
      transaction_type: 'transfer_in',
      quantity: quantity,
      previous_quantity: toStock?.stock_quantity || 0,
      new_quantity: (toStock?.stock_quantity || 0) + quantity,
      unit_cost: 0,
      total_cost: 0,
      reference_number: reference,
      supplier_name: '',
      notes: `Transfer in: ${reference}`,
      created_by: createdBy || null,
    } as any);

    return { success: true };
  }

  async createAdjustment(params: {
    productId: string;
    storeId: string;
    adjustmentType: 'increase' | 'decrease' | 'set';
    quantity: number;
    reason: string;
    referenceNumber?: string;
    createdBy?: string;
  }): Promise<{ success: boolean; error?: string }> {
    const stock = await this.getProductStock(params.productId, params.storeId);
    const currentQty = stock?.stock_quantity || 0;

    let newQty: number;
    switch (params.adjustmentType) {
      case 'increase':
        newQty = currentQty + params.quantity;
        break;
      case 'decrease':
        newQty = Math.max(0, currentQty - params.quantity);
        break;
      case 'set':
        newQty = Math.max(0, params.quantity);
        break;
      default:
        return { success: false, error: 'Invalid adjustment type' };
    }

    const adjustmentQty = newQty - currentQty;

    if (stock) {
      await this.update(stock.id, { stock_quantity: newQty } as any);
    } else {
      await this.create({
        product_id: params.productId,
        store_id: params.storeId,
        stock_quantity: newQty,
      } as any);
    }

    await this.adjustmentRepo.create({
      adjustment_number: `ADJ-${Date.now()}`,
      product_id: params.productId,
      store_id: params.storeId,
      adjustment_type: params.adjustmentType,
      quantity_before: currentQty,
      quantity_after: newQty,
      adjustment_quantity: adjustmentQty,
      reason: params.reason,
      reference_number: params.referenceNumber || '',
      created_by: params.createdBy || null,
    } as any);

    await this.transactionRepo.create({
      product_id: params.productId,
      store_id: params.storeId,
      transaction_type: `adjustment_${params.adjustmentType}`,
      quantity: adjustmentQty,
      previous_quantity: currentQty,
      new_quantity: newQty,
      unit_cost: 0,
      total_cost: 0,
      reference_number: params.referenceNumber || '',
      supplier_name: '',
      notes: `Adjustment (${params.adjustmentType}): ${params.reason}`,
      created_by: params.createdBy || null,
    } as any);

    return { success: true };
  }

  async createCountSession(params: {
    storeId: string;
    entries: Array<{ product_id: string; system_quantity: number }>;
    notes?: string;
    countedBy?: string;
  }): Promise<StockCountSessionEntity> {
    const session = await this.countSessionRepo.create({
      session_number: `CS-${Date.now()}`,
      store_id: params.storeId,
      status: 'in_progress',
      notes: params.notes || '',
      counted_by: params.countedBy || null,
      counted_at: '',
      reviewed_by: null,
      reviewed_at: '',
      rejection_reason: '',
    } as any) as StockCountSessionEntity;

    const entries = params.entries.map(entry => ({
      session_id: session.id,
      product_id: entry.product_id,
      system_quantity: entry.system_quantity,
      counted_quantity: 0,
      variance: 0,
      variance_reason: '',
      is_counted: false,
      counted_notes: '',
    })) as StockCountEntryEntity[];

    await this.countEntryRepo.bulkCreate(entries as any);

    return session;
  }

  async completeCountSession(
    sessionId: string,
    countedEntries: Array<{ product_id: string; counted_quantity: number; variance_reason?: string; notes?: string }>,
    completedBy?: string
  ): Promise<{ success: boolean; error?: string; variances: Array<{ product_id: string; variance: number }> }> {
    const session = await this.countSessionRepo.findById(sessionId);
    if (!session) return { success: false, error: 'Session not found', variances: [] };

    const variances: Array<{ product_id: string; variance: number }> = [];

    for (const entry of countedEntries) {
      const existingEntries = await this.countEntryRepo.findByIndex('session_id', sessionId) as StockCountEntryEntity[];
      const existingEntry = existingEntries.find(e => e.product_id === entry.product_id);
      if (!existingEntry) continue;

      const variance = entry.counted_quantity - existingEntry.system_quantity;

      await this.countEntryRepo.update(existingEntry.id, {
        counted_quantity: entry.counted_quantity,
        variance,
        variance_reason: entry.variance_reason || '',
        is_counted: true,
        counted_notes: entry.notes || '',
      } as any);

      if (variance !== 0) {
        const stock = await this.getProductStock(entry.product_id, session.store_id!);
        if (stock) {
          await this.update(stock.id, { stock_quantity: entry.counted_quantity } as any);
        }

        await this.transactionRepo.create({
          product_id: entry.product_id,
          store_id: session.store_id!,
          transaction_type: 'stock_count',
          quantity: variance,
          previous_quantity: existingEntry.system_quantity,
          new_quantity: entry.counted_quantity,
          unit_cost: 0,
          total_cost: 0,
          reference_number: session.session_number,
          supplier_name: '',
          notes: `Stock count adjustment: ${entry.variance_reason || 'Count variance'}`,
          created_by: completedBy || null,
        } as any);

        variances.push({ product_id: entry.product_id, variance });
      }
    }

    await this.countSessionRepo.update(sessionId, {
      status: 'completed',
      counted_at: new Date().toISOString(),
      counted_by: completedBy || session.counted_by,
    } as any);

    return { success: true, variances };
  }

  async getLowStockNotifications(storeId?: string): Promise<StockNotificationEntity[]> {
    const filter: any = { is_resolved: false };
    if (storeId) filter.store_id = storeId;
    return this.notificationRepo.findAll({ filter }) as Promise<StockNotificationEntity[]>;
  }

  async createOrderRequest(params: {
    storeId: string;
    items: Array<{ product_id: string; quantity: number; unit_cost: number }>;
    notes?: string;
    requestedBy?: string;
  }): Promise<OrderRequestEntity> {
    const request = await this.orderRequestRepo.create({
      request_number: `OR-${Date.now()}`,
      store_id: params.storeId,
      status: 'pending',
      notes: params.notes || '',
      requested_by: params.requestedBy || null,
      approved_by: null,
      approved_at: '',
    } as any) as OrderRequestEntity;

    const items = params.items.map(item => ({
      request_id: request.id,
      product_id: item.product_id,
      quantity: item.quantity,
      unit_cost: item.unit_cost,
    })) as OrderRequestItemEntity[];

    await this.orderRequestItemRepo.bulkCreate(items as any);

    return request;
  }

  async bulkReceive(params: {
    storeId: string;
    items: Array<{ product_id: string; product_name: string; quantity: number; unit_cost: number }>;
    supplierName?: string;
    notes?: string;
    createdBy?: string;
  }): Promise<BulkReceiveEntity> {
    const totalQty = params.items.reduce((sum, i) => sum + i.quantity, 0);
    const totalCost = params.items.reduce((sum, i) => sum + (i.quantity * i.unit_cost), 0);

    const receive = await this.bulkReceiveRepo.create({
      receive_number: `REC-${Date.now()}`,
      store_id: params.storeId,
      supplier_name: params.supplierName || '',
      notes: params.notes || '',
      item_count: params.items.length,
      total_quantity: totalQty,
      total_cost: totalCost,
      created_by: params.createdBy || null,
    } as any) as BulkReceiveEntity;

    for (const item of params.items) {
      await this.addStock(item.product_id, params.storeId, item.quantity, item.unit_cost, receive.receive_number, 'bulk_receive', params.supplierName || '', params.createdBy);
    }

    return receive;
  }

  private async addStock(
    productId: string,
    storeId: string,
    quantity: number,
    unitCost: number,
    reference: string,
    transactionType: string = 'purchase',
    supplierName: string = '',
    createdBy?: string
  ): Promise<{ success: boolean }> {
    const stock = await this.getProductStock(productId, storeId);
    const currentStock = stock?.stock_quantity || 0;
    const newQty = currentStock + quantity;

    if (stock) {
      await this.update(stock.id, { stock_quantity: newQty } as any);
    } else {
      await this.create({
        product_id: productId,
        store_id: storeId,
        stock_quantity: quantity,
      } as any);
    }

    await this.transactionRepo.create({
      product_id: productId,
      store_id: storeId,
      transaction_type: transactionType,
      quantity: quantity,
      previous_quantity: currentStock,
      new_quantity: newQty,
      unit_cost: unitCost,
      total_cost: quantity * unitCost,
      notes: `${transactionType} - ${reference}`,
      reference_number: reference,
      supplier_name: supplierName,
      created_by: createdBy || null,
    } as any);

    return { success: true };
  }
}

export const stockRepository = new StockRepository();
