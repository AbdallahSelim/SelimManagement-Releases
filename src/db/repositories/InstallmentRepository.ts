import { BaseRepository } from './BaseRepository';
import { db } from '../database';
import { TABLES } from '../types';
import type { InstallmentEntity, InstallmentPaymentEntity, SaleEntity } from '../types';

export class InstallmentRepository extends BaseRepository<InstallmentEntity> {
  private paymentRepo: BaseRepository<InstallmentPaymentEntity>;
  private saleRepo: BaseRepository<SaleEntity>;

  constructor() {
    super(TABLES.INSTALLMENTS as any);
    this.paymentRepo = new BaseRepository<InstallmentPaymentEntity>(TABLES.INSTALLMENT_PAYMENTS as any);
    this.saleRepo = new BaseRepository<SaleEntity>(TABLES.SALES as any);
  }

  async findBySale(saleId: string): Promise<InstallmentEntity | undefined> {
    return this.findOne({ sale_id: saleId } as any);
  }

  async findByCustomer(customerId: string): Promise<InstallmentEntity[]> {
    return this.findAll({ filter: { customer_id: customerId } as any, orderBy: { field: 'created_at', direction: 'desc' } });
  }

  async findPending(): Promise<InstallmentEntity[]> {
    return this.findAll({ filter: { status: 'pending' } as any });
  }

  async findOverdue(): Promise<InstallmentEntity[]> {
    const installments = await this.findPending();
    const now = new Date();
    return installments.filter(i => i.next_due_date && new Date(i.next_due_date) < now);
  }

  async findDueSoon(days: number = 7): Promise<InstallmentEntity[]> {
    const installments = await this.findPending();
    const future = new Date();
    future.setDate(future.getDate() + days);
    return installments.filter(i => {
      if (!i.next_due_date) return false;
      const dueDate = new Date(i.next_due_date);
      return dueDate >= new Date() && dueDate <= future;
    });
  }

  async getPayments(installmentId: string): Promise<InstallmentPaymentEntity[]> {
    return this.paymentRepo.findByIndex('installment_id', installmentId) as Promise<InstallmentPaymentEntity[]>;
  }

  async recordPayment(params: {
    installmentId: string;
    amount: number;
    paymentMethod: string;
    paymentDate?: string;
    referenceNumber?: string;
    notes?: string;
    storeId?: string;
    saleId: string;
    receivedBy?: string;
    receivedByName?: string;
    customerName?: string;
  }): Promise<{
    payment: InstallmentPaymentEntity;
    updatedInstallment: InstallmentEntity;
    updatedSale?: SaleEntity;
  }> {
    const installment = await this.findById(params.installmentId);
    if (!installment) throw new Error('Installment not found');

    const newPaidAmount = (installment.paid_amount || 0) + params.amount;
    const newRemaining = Math.max(0, (installment.total_amount || 0) - newPaidAmount);
    const newMonthsPaid = (installment.months_paid || 0) + 1;
    const isCompleted = newRemaining <= 0;

    const nextDueDate = new Date();
    nextDueDate.setMonth(nextDueDate.getMonth() + 1);

    const payment = await this.paymentRepo.create({
      installment_id: params.installmentId,
      amount: params.amount,
      payment_method: params.paymentMethod,
      payment_date: params.paymentDate || new Date().toISOString(),
      received_by: params.receivedBy || '',
      received_by_name: params.receivedByName || '',
      reference_number: params.referenceNumber || '',
      notes: params.notes || '',
      store_id: params.storeId || installment.store_id,
      sale_id: params.saleId || installment.sale_id,
    } as any) as InstallmentPaymentEntity;

    const updatedInstallment = await this.update(params.installmentId, {
      paid_amount: newPaidAmount,
      remaining_amount: newRemaining,
      months_paid: newMonthsPaid,
      last_payment_date: new Date().toISOString(),
      next_due_date: nextDueDate.toISOString(),
      status: isCompleted ? 'completed' : 'pending',
    } as any) as InstallmentEntity;

    let updatedSale: SaleEntity | undefined;
    if (params.saleId) {
      const sale = await this.saleRepo.findById(params.saleId);
      if (sale) {
        updatedSale = await this.saleRepo.update(params.saleId, {
          paid_amount: (sale.paid_amount || 0) + params.amount,
          remaining_amount: Math.max(0, (sale.remaining_amount || 0) - params.amount),
          status: newRemaining <= 0 ? 'completed' : sale.status,
        } as any) as SaleEntity;
      }
    }

    return { payment, updatedInstallment, updatedSale };
  }

  async getInstallmentStats(): Promise<{
    total: number;
    totalAmount: number;
    totalPaid: number;
    totalRemaining: number;
    overdueCount: number;
    pendingCount: number;
    completedCount: number;
  }> {
    const all = await this.findAll();
    const pending = all.filter(i => i.status === 'pending');
    const now = new Date();
    const overdue = pending.filter(i => i.next_due_date && new Date(i.next_due_date) < now);

    return {
      total: all.length,
      totalAmount: all.reduce((s, i) => s + (i.total_amount || 0), 0),
      totalPaid: all.reduce((s, i) => s + (i.paid_amount || 0), 0),
      totalRemaining: all.reduce((s, i) => s + (i.remaining_amount || 0), 0),
      overdueCount: overdue.length,
      pendingCount: pending.length,
      completedCount: all.filter(i => i.status === 'completed').length,
    };
  }

  async recordDownPayment(params: {
    saleId: string;
    customerId: string;
    customerName: string;
    totalAmount: number;
    downPayment: number;
    monthlyAmount: number;
    numberOfMonths: number;
    dueDate?: string;
    paymentMethod: string;
    storeId?: string;
    createdBy?: string;
  }): Promise<{
    installment: InstallmentEntity;
    payment: InstallmentPaymentEntity;
  }> {
    const remainingAmount = params.totalAmount - params.downPayment;
    const dueDate = params.dueDate ? new Date(params.dueDate) : new Date();
    if (!params.dueDate) dueDate.setMonth(dueDate.getMonth() + 1);

    const installment = await this.create({
      sale_id: params.saleId,
      customer_id: params.customerId,
      customer_name: params.customerName,
      total_amount: params.totalAmount,
      paid_amount: params.downPayment,
      remaining_amount: remainingAmount,
      installment_amount: params.monthlyAmount,
      number_of_months: params.numberOfMonths,
      months_paid: params.downPayment > 0 ? 1 : 0,
      start_date: new Date().toISOString(),
      end_date: new Date(new Date().setMonth(new Date().getMonth() + params.numberOfMonths)).toISOString(),
      next_due_date: dueDate.toISOString(),
      due_day: dueDate.getDate(),
      status: remainingAmount <= 0 ? 'completed' : 'pending',
      store_id: params.storeId || null,
      created_by: params.createdBy || null,
      down_payment: params.downPayment,
    } as any) as InstallmentEntity;

    let payment: InstallmentPaymentEntity | undefined;
    if (params.downPayment > 0) {
      payment = await this.paymentRepo.create({
        installment_id: installment.id,
        amount: params.downPayment,
        payment_method: params.paymentMethod,
        payment_date: new Date().toISOString(),
        received_by: params.createdBy || '',
        received_by_name: '',
        reference_number: '',
        notes: 'Down payment',
        store_id: params.storeId || null,
        sale_id: params.saleId,
      } as any) as InstallmentPaymentEntity;
    }

    return { installment, payment: payment! };
  }
}

export const installmentRepository = new InstallmentRepository();
