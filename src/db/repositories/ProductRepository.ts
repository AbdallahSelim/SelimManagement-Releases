import { BaseRepository } from './BaseRepository';
import { db } from '../database';
import { TABLES } from '../types';
import { createBaseEntity } from '../sync/metadata';
import { syncQueue } from '../sync/queue';
import type { ProductEntity, ProductStockEntity, StockTransactionEntity, CategoryEntity } from '../types';

export class ProductRepository extends BaseRepository<ProductEntity> {
  private stockRepo: BaseRepository<ProductStockEntity>;
  private transactionRepo: BaseRepository<StockTransactionEntity>;
  private categoryRepo: BaseRepository<CategoryEntity>;

  constructor() {
    super(TABLES.PRODUCTS as any);
    this.stockRepo = new BaseRepository<ProductStockEntity>(TABLES.PRODUCT_STOCK as any);
    this.transactionRepo = new BaseRepository<StockTransactionEntity>(TABLES.STOCK_TRANSACTIONS as any);
    this.categoryRepo = new BaseRepository<CategoryEntity>(TABLES.CATEGORIES as any);
  }

  async findByBarcode(barcode: string): Promise<ProductEntity | undefined> {
    return this.findOne({ barcode } as any);
  }

  async findByCategory(categoryId: string): Promise<ProductEntity[]> {
    return this.findAll({ filter: { category: categoryId } as any });
  }

  async findActive(): Promise<ProductEntity[]> {
    return this.findAll({ filter: { is_active: true } as any });
  }

  async findLowStock(threshold?: number): Promise<ProductEntity[]> {
    const products = await this.findAll({ filter: { is_active: true } as any });
    return products.filter(p => (p.stock_quantity || 0) <= (threshold || p.min_stock_alert || 10));
  }

  async search(query: string): Promise<ProductEntity[]> {
    const products = await this.findAll({ filter: { is_active: true } as any });
    const q = query.toLowerCase();
    return products.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.name_ar.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
    );
  }

  async getStockByStore(productId: string, storeId: string): Promise<ProductStockEntity | undefined> {
    const stocks = await this.stockRepo.query({
      index: '[product_id+store_id]',
      equals: [productId, storeId],
      limit: 1,
    });
    return stocks[0] as ProductStockEntity | undefined;
  }

  async getAllStock(productId: string): Promise<ProductStockEntity[]> {
    return this.stockRepo.findByIndex('product_id', productId) as Promise<ProductStockEntity[]>;
  }

  async createWithStock(
    productData: Partial<ProductEntity>,
    storeId: string,
    initialQuantity: number = 0
  ): Promise<ProductEntity> {
    const product = await this.create(productData as any) as ProductEntity;

    await this.stockRepo.create({
      product_id: product.id,
      store_id: storeId,
      stock_quantity: initialQuantity,
    } as any);

    if (initialQuantity > 0) {
      await this.transactionRepo.create({
        product_id: product.id,
        store_id: storeId,
        transaction_type: 'initial_stock',
        quantity: initialQuantity,
        previous_quantity: 0,
        new_quantity: initialQuantity,
        unit_cost: product.purchase_price || 0,
        total_cost: initialQuantity * (product.purchase_price || 0),
        notes: 'Initial stock entry',
        reference_number: '',
        supplier_name: '',
        created_by: '',
      } as any);

      await this.update(product.id, { stock_quantity: initialQuantity } as any);
    }

    return product;
  }

  async deductStock(
    productId: string,
    storeId: string,
    quantity: number,
    reference: string,
    createdBy?: string
  ): Promise<{ success: boolean; error?: string }> {
    const stock = await this.getStockByStore(productId, storeId);
    const currentStock = stock?.stock_quantity || 0;

    if (currentStock < quantity) {
      return { success: false, error: `Insufficient stock. Available: ${currentStock}, Required: ${quantity}` };
    }

    const newQty = currentStock - quantity;

    if (stock) {
      await this.stockRepo.update(stock.id, { stock_quantity: newQty } as any);
    }

    const product = await this.findById(productId);
    if (product) {
      await this.update(productId, { stock_quantity: Math.max(0, (product.stock_quantity || 0) - quantity) } as any);
    }

    await this.transactionRepo.create({
      product_id: productId,
      store_id: storeId,
      transaction_type: 'sale',
      quantity: -quantity,
      previous_quantity: currentStock,
      new_quantity: newQty,
      unit_cost: product?.purchase_price || 0,
      total_cost: quantity * (product?.purchase_price || 0),
      notes: `Sale deduction - ${reference}`,
      reference_number: reference,
      supplier_name: '',
      created_by: createdBy || '',
    } as any);

    return { success: true };
  }

  async addStock(
    productId: string,
    storeId: string,
    quantity: number,
    unitCost: number,
    reference: string,
    transactionType: string = 'purchase',
    supplierName: string = '',
    createdBy?: string
  ): Promise<{ success: boolean }> {
    const stock = await this.getStockByStore(productId, storeId);
    const currentStock = stock?.stock_quantity || 0;
    const newQty = currentStock + quantity;

    if (stock) {
      await this.stockRepo.update(stock.id, { stock_quantity: newQty } as any);
    } else {
      await this.stockRepo.create({
        product_id: productId,
        store_id: storeId,
        stock_quantity: quantity,
      } as any);
    }

    const product = await this.findById(productId);
    if (product) {
      await this.update(productId, { stock_quantity: (product.stock_quantity || 0) + quantity } as any);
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
      created_by: createdBy || '',
    } as any);

    return { success: true };
  }

  async transferStock(
    productId: string,
    fromStoreId: string,
    toStoreId: string,
    quantity: number,
    reference: string,
    createdBy?: string
  ): Promise<{ success: boolean; error?: string }> {
    const deductResult = await this.deductStock(productId, fromStoreId, quantity, `Transfer out: ${reference}`, createdBy);
    if (!deductResult.success) return deductResult;

    await this.addStock(productId, toStoreId, quantity, 0, `Transfer in: ${reference}`, 'transfer', '', createdBy);

    return { success: true };
  }

  async getCategories(): Promise<CategoryEntity[]> {
    return this.categoryRepo.findAll({ filter: { is_active: true } as any });
  }

  async createCategory(data: Partial<CategoryEntity>): Promise<CategoryEntity> {
    return this.categoryRepo.create(data as any) as Promise<CategoryEntity>;
  }

  async updateCategory(id: string, changes: Partial<CategoryEntity>): Promise<CategoryEntity | undefined> {
    return this.categoryRepo.update(id, changes as any) as Promise<CategoryEntity | undefined>;
  }

  async deleteCategory(id: string): Promise<boolean> {
    return this.categoryRepo.softDelete(id);
  }

  async getStockTransactions(
    productId: string,
    options?: { limit?: number; offset?: number }
  ): Promise<StockTransactionEntity[]> {
    return this.transactionRepo.query({
      index: 'product_id',
      equals: productId,
      limit: options?.limit,
    }) as Promise<StockTransactionEntity[]>;
  }
}

export const productRepository = new ProductRepository();
