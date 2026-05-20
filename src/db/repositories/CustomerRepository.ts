import { BaseRepository } from './BaseRepository';
import { TABLES } from '../types';
import type { CustomerEntity, SaleEntity, InstallmentEntity } from '../types';

export class CustomerRepository extends BaseRepository<CustomerEntity> {
  constructor() {
    super(TABLES.CUSTOMERS as any);
  }

  async findByPhone(phone: string): Promise<CustomerEntity | undefined> {
    return this.findOne({ phone } as any);
  }

  async search(query: string): Promise<CustomerEntity[]> {
    const customers = await this.findAll({ filter: { is_active: true } as any });
    const q = query.toLowerCase();
    return customers.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.name_ar.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      c.national_id.includes(q)
    );
  }

  async findInstallmentCustomers(): Promise<CustomerEntity[]> {
    return this.findAll({ filter: { customer_type: 'installment', is_active: true } as any });
  }

  async getWithOutstandingBalance(): Promise<(CustomerEntity & { outstanding: number })[]> {
    const customers = await this.findAll({ filter: { is_active: true } as any });
    return customers
      .filter(c => (c.balance || 0) > 0)
      .map(c => ({ ...c, outstanding: c.balance || 0 }))
      .sort((a, b) => b.outstanding - a.outstanding);
  }

  async getTopCustomers(limit: number = 10): Promise<(CustomerEntity & { totalPurchases: number })[]> {
    const customers = await this.findAll({ filter: { is_active: true } as any });
    return customers
      .map(c => ({ ...c, totalPurchases: c.total_purchases || 0 }))
      .sort((a, b) => b.totalPurchases - a.totalPurchases)
      .slice(0, limit);
  }
}

export const customerRepository = new CustomerRepository();
