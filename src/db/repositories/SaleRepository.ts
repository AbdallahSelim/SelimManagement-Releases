import { BaseRepository } from './BaseRepository';
import { db } from '../database';
import { TABLES } from '../types';
import { createBaseEntity, generateId } from '../sync/metadata';
import { syncQueue } from '../sync/queue';
import type { SaleEntity, SaleItemEntity, InstallmentEntity, StockTransactionEntity } from '../types';

export class SaleRepository extends BaseRepository<SaleEntity> {
  private saleItemRepo: BaseRepository<SaleItemEntity>;

  constructor() {
    super(TABLES.SALES as any);
    this.saleItemRepo = new BaseRepository<SaleItemEntity>(TABLES.SALE_ITEMS as any);
  }

  async findByInvoiceNumber(invoiceNumber: string): Promise<SaleEntity | undefined> {
    return this.findOne({ invoice_number: invoiceNumber } as any);
  }

  async findByStore(storeId: string): Promise<SaleEntity[]> {
    return this.findAll({ filter: { store_id: storeId } as any, orderBy: { field: 'created_at', direction: 'desc' } });
  }

  async findByCustomer(customerId: string): Promise<SaleEntity[]> {
    return this.findAll({ filter: { customer_id: customerId } as any, orderBy: { field: 'created_at', direction: 'desc' } });
  }

  async findPendingInstallments(): Promise<SaleEntity[]> {
    return this.findAll({ filter: { sale_type: 'installment', status: 'pending' } as any });
  }

  async getSaleWithItems(saleId: string): Promise<{ sale: SaleEntity | undefined; items: SaleItemEntity[] }> {
    const sale = await this.findById(saleId);
    const items = await this.saleItemRepo.findByIndex('sale_id', saleId);
    return { sale, items };
  }

  async getTotalForPeriod(startDate: string, endDate: string): Promise<number> {
    const sales = await this.query({
      index: 'created_at',
      between: [startDate, endDate],
      filter: (s: SaleEntity) => s.status !== 'cancelled' && !s.deleted_at,
    });
    return sales.reduce((sum: number, s: SaleEntity) => sum + (s.total_amount || 0), 0);
  }

  async processCompleteSale(params: {
    saleType: string;
    totalAmount: number;
    downPayment: number;
    amountReceived: number;
    customerId: string | null;
    customerName: string;
    storeId: string | null;
    items: Array<{
      product_id: string;
      product_name: string;
      qty: number;
      price: number;
      subtotal: number;
    }>;
    paymentMethod: string;
    createdBy: string | null;
    employeeId: string | null;
    dueDate?: string;
    months?: number;
    notes?: string;
    invoiceNumber: string;
  }): Promise<{
    sale: SaleEntity;
    items: SaleItemEntity[];
    installment?: InstallmentEntity;
  }> {
    const saleData = {
      invoice_number: params.invoiceNumber,
      sale_type: params.saleType,
      customer_id: params.customerId,
      customer_name: params.customerName,
      total_amount: params.totalAmount,
      paid_amount: params.saleType === 'cash' ? params.totalAmount : params.downPayment,
      remaining_amount: params.saleType === 'cash' ? 0 : params.totalAmount - params.downPayment,
      down_payment: params.saleType === 'installment' ? params.downPayment : params.totalAmount,
      status: params.saleType === 'cash' ? 'completed' : 'pending',
      store_id: params.storeId,
      created_by: params.createdBy,
      employee_id: params.employeeId,
      payment_method: params.paymentMethod,
      notes: params.notes || '',
      returned: false,
      discount_amount: 0,
      discount_type: '',
      subtotal: params.totalAmount,
    };

    const sale = await this.create(saleData as any) as SaleEntity;

    const saleItems = params.items.map(item => ({
      sale_id: sale.id,
      product_id: item.product_id,
      product_name: item.product_name,
      quantity: item.qty,
      unit_price: item.price,
      total_price: item.subtotal,
      store_id: params.storeId,
    })) as SaleItemEntity[];

    const createdItems = await this.saleItemRepo.bulkCreate(saleItems as any);

    let installment: InstallmentEntity | undefined;
    if (params.saleType === 'installment' && params.customerId && params.months) {
      const remainingAmount = params.totalAmount - params.downPayment;
      const monthlyAmt = remainingAmount / params.months;
      const dueDate = params.dueDate ? new Date(params.dueDate) : new Date();
      if (!params.dueDate) dueDate.setMonth(dueDate.getMonth() + 1);

      const installmentRepo = new BaseRepository<InstallmentEntity>(TABLES.INSTALLMENTS as any);
      installment = await installmentRepo.create({
        sale_id: sale.id,
        customer_id: params.customerId,
        customer_name: params.customerName,
        total_amount: params.totalAmount,
        paid_amount: params.downPayment,
        remaining_amount: remainingAmount,
        installment_amount: monthlyAmt,
        number_of_months: params.months,
        months_paid: params.downPayment > 0 ? 1 : 0,
        start_date: new Date().toISOString(),
        end_date: new Date(new Date().setMonth(new Date().getMonth() + params.months)).toISOString(),
        next_due_date: dueDate.toISOString(),
        due_day: dueDate.getDate(),
        status: remainingAmount <= 0 ? 'completed' : 'pending',
        store_id: params.storeId,
        created_by: params.createdBy,
        down_payment: params.downPayment,
      } as any) as InstallmentEntity;
    }

    return { sale, items: createdItems as SaleItemEntity[], installment };
  }

  async getTodaySales(storeId?: string): Promise<{ total: number; count: number }> {
    const today = new Date().toISOString().split('T')[0];
    const sales = await this.query({
      index: 'created_at',
      above: today,
      filter: (s: SaleEntity) => 
        s.status !== 'cancelled' && 
        !s.deleted_at && 
        (storeId ? s.store_id === storeId : true),
    });
    return {
      total: sales.reduce((sum: number, s: SaleEntity) => sum + (s.total_amount || 0), 0),
      count: sales.length,
    };
  }
}

export const saleRepository = new SaleRepository();
