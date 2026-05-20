import Dexie, { type Table } from 'dexie';
import { DB_SCHEMA, SYNC_SCHEMA, SCHEMA_VERSION } from './schema';
import type {
  ProductEntity, CategoryEntity, StoreEntity, CustomerEntity, SupplierEntity,
  SaleEntity, SaleItemEntity, SalesReturnEntity, ReturnItemEntity,
  InstallmentEntity, InstallmentPaymentEntity, PaymentMethodEntity,
  ExpenseEntity, ExpenseCategoryEntity, CashHandoverEntity,
  PurchaseOrderEntity, PurchaseOrderItemEntity, PurchaseDeliveryEntity,
  PurchaseDeliveryItemEntity, ProductStockEntity, StockTransactionEntity,
  StockTransferEntity, StockTransferItemEntity, StockAdjustmentEntity,
  StockCountSessionEntity, StockCountEntryEntity, StockNotificationEntity,
  OrderRequestEntity, OrderRequestItemEntity, BulkReceiveEntity,
  EmployeeEntity, EmployeePositionEntity, EmployeeAttendanceEntity,
  EmployeeLeaveRequestEntity, EmployeeFieldTripEntity, EmployeeBonusEntity,
  EmployeeDeductionEntity, EmployeeAuditLogEntity,
  EmployeePerformanceReviewEntity, PayrollEntity, TaskEntity,
  CommissionPeriodEntity, CommissionCalculationEntity,
  JournalEntryEntity, JournalEntryLineEntity, ChartOfAccountEntity,
  SupplierAccountEntity, SupplierInvoiceEntity, SupplierPaymentEntity,
  UserRoleEntity, CompanySettingEntity, PurchaseNotificationEntity,
  ReconciliationEntity, PriceTypeEntity, ProductPriceEntity, ImageEntity,
  UserProfileEntity, SyncQueueEntity, SyncLogEntity,
  LicenseEntity, GlobalSettingEntity,
} from './types';

export class ERPDatabase extends Dexie {
  products!: Table<ProductEntity>;
  categories!: Table<CategoryEntity>;
  stores!: Table<StoreEntity>;
  customers!: Table<CustomerEntity>;
  suppliers!: Table<SupplierEntity>;
  sales!: Table<SaleEntity>;
  sale_items!: Table<SaleItemEntity>;
  sales_returns!: Table<SalesReturnEntity>;
  return_items!: Table<ReturnItemEntity>;
  installments!: Table<InstallmentEntity>;
  installment_payments!: Table<InstallmentPaymentEntity>;
  payment_methods!: Table<PaymentMethodEntity>;
  expenses!: Table<ExpenseEntity>;
  expense_categories!: Table<ExpenseCategoryEntity>;
  cash_handovers!: Table<CashHandoverEntity>;
  purchase_orders!: Table<PurchaseOrderEntity>;
  purchase_order_items!: Table<PurchaseOrderItemEntity>;
  purchase_deliveries!: Table<PurchaseDeliveryEntity>;
  purchase_delivery_items!: Table<PurchaseDeliveryItemEntity>;
  product_stock!: Table<ProductStockEntity>;
  stock_transactions!: Table<StockTransactionEntity>;
  stock_transfers!: Table<StockTransferEntity>;
  stock_transfer_items!: Table<StockTransferItemEntity>;
  stock_adjustments!: Table<StockAdjustmentEntity>;
  stock_count_sessions!: Table<StockCountSessionEntity>;
  stock_count_entries!: Table<StockCountEntryEntity>;
  stock_notifications!: Table<StockNotificationEntity>;
  order_requests!: Table<OrderRequestEntity>;
  order_request_items!: Table<OrderRequestItemEntity>;
  bulk_receives!: Table<BulkReceiveEntity>;
  employees!: Table<EmployeeEntity>;
  employee_positions!: Table<EmployeePositionEntity>;
  employee_attendance!: Table<EmployeeAttendanceEntity>;
  employee_leave_requests!: Table<EmployeeLeaveRequestEntity>;
  employee_field_trips!: Table<EmployeeFieldTripEntity>;
  employee_bonuses!: Table<EmployeeBonusEntity>;
  employee_deductions!: Table<EmployeeDeductionEntity>;
  employee_audit_log!: Table<EmployeeAuditLogEntity>;
  employee_performance_reviews!: Table<EmployeePerformanceReviewEntity>;
  payroll!: Table<PayrollEntity>;
  tasks!: Table<TaskEntity>;
  commission_periods!: Table<CommissionPeriodEntity>;
  commission_calculations!: Table<CommissionCalculationEntity>;
  journal_entries!: Table<JournalEntryEntity>;
  journal_entry_lines!: Table<JournalEntryLineEntity>;
  chart_of_accounts!: Table<ChartOfAccountEntity>;
  supplier_accounts!: Table<SupplierAccountEntity>;
  supplier_invoices!: Table<SupplierInvoiceEntity>;
  supplier_payments!: Table<SupplierPaymentEntity>;
  user_roles!: Table<UserRoleEntity>;
  company_settings!: Table<CompanySettingEntity>;
  purchase_notifications!: Table<PurchaseNotificationEntity>;
  reconciliations!: Table<ReconciliationEntity>;
  price_types!: Table<PriceTypeEntity>;
  product_prices!: Table<ProductPriceEntity>;
  images!: Table<ImageEntity>;
  user_profiles!: Table<UserProfileEntity>;
  licenses!: Table<LicenseEntity>;
  global_settings!: Table<GlobalSettingEntity>;
  syncQueue!: Table<SyncQueueEntity>;
  syncLog!: Table<SyncLogEntity>;
  private static instance: ERPDatabase;

  constructor() {
    super('ERPLocalDB');
    this.version(SCHEMA_VERSION).stores({
      ...DB_SCHEMA,
      ...SYNC_SCHEMA,
    });
  }

  static getInstance(): ERPDatabase {
    if (!ERPDatabase.instance) {
      ERPDatabase.instance = new ERPDatabase();
    }
    return ERPDatabase.instance;
  }

  async resetDatabase(): Promise<void> {
    const tableNames = Object.keys(DB_SCHEMA);
    await this.transaction('rw', tableNames.map(t => this.table(t)), async () => {
      for (const name of tableNames) {
        await this.table(name).clear();
      }
    });
    await this.syncQueue.clear();
    await this.syncLog.clear();
  }
}

export const db = ERPDatabase.getInstance();
