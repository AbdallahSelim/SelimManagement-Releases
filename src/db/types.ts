export type SyncStatus = 'synced' | 'pending_create' | 'pending_update' | 'pending_delete' | 'conflict' | 'error';
export type UploadStatus = 'pending' | 'uploading' | 'uploaded' | 'failed';

export interface BaseEntity {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
  device_id: string;
  branch_id: string | null;
  version: number;
  last_synced_at: string | null;
}

export interface ProductEntity extends BaseEntity {
  name: string;
  name_ar: string;
  category: string | null;
  barcode: string;
  sku: string;
  description: string;
  image_url: string;
  min_stock_alert: number;
  is_active: boolean;
  purchase_price: number;
  store_price: number;
  field_price: number;
  is_on_sale: boolean;
  sale_price: number;
  stock_quantity: number;
  min_qty_for_discount: number;
  bulk_price: number;
  wholesale_price: number;
}

export interface CategoryEntity extends BaseEntity {
  name: string;
  description: string;
  is_active: boolean;
}

export interface StoreEntity extends BaseEntity {
  name_en: string;
  name_ar: string;
  address: string;
  phone: string;
  store_category: string;
  cash_prefix: string;
  laypay_prefix: string;
  receive_prefix: string;
  is_active: boolean;
  is_default: boolean;
  store_price: number;
}

export interface CustomerEntity extends BaseEntity {
  name: string;
  name_ar: string;
  email: string;
  phone: string;
  phone2: string;
  national_id: string;
  address: string;
  work_address: string;
  customer_type: string;
  is_active: boolean;
  total_purchases: number;
  balance: number;
}

export interface SupplierEntity extends BaseEntity {
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  is_active: boolean;
}

export interface SaleEntity extends BaseEntity {
  invoice_number: string;
  sale_type: string;
  customer_id: string | null;
  customer_name: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  down_payment: number;
  status: string;
  store_id: string | null;
  created_by: string | null;
  employee_id: string | null;
  payment_method: string;
  notes: string;
  returned: boolean;
  discount_amount: number;
  discount_type: string;
  subtotal: number;
}

export interface SaleItemEntity extends BaseEntity {
  sale_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  store_id: string | null;
}

export interface SalesReturnEntity extends BaseEntity {
  sale_id: string;
  invoice_number: string;
  customer_name: string;
  total_amount: number;
  reason: string;
  status: string;
  store_id: string | null;
  created_by: string | null;
}

export interface ReturnItemEntity extends BaseEntity {
  return_id: string;
  sale_item_id: string;
  product_id: string;
  product_name: string;
  original_qty: number;
  return_qty: number;
  unit_price: number;
  subtotal: number;
}

export interface InstallmentEntity extends BaseEntity {
  sale_id: string;
  customer_id: string;
  customer_name: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  installment_amount: number;
  number_of_months: number;
  months_paid: number;
  down_payment: number;
  due_day: number;
  start_date: string;
  end_date: string;
  next_due_date: string;
  last_payment_date: string;
  status: string;
  store_id: string | null;
  created_by: string | null;
}

export interface InstallmentPaymentEntity extends BaseEntity {
  installment_id: string;
  amount: number;
  payment_method: string;
  payment_date: string;
  received_by: string;
  received_by_name: string;
  reference_number: string;
  notes: string;
  store_id: string | null;
  sale_id: string | null;
}

export interface PaymentMethodEntity extends BaseEntity {
  name: string;
  type: string;
  is_active: boolean;
}

export interface ExpenseEntity extends BaseEntity {
  expense_type: string;
  category_id: string | null;
  amount: number;
  description: string;
  store_id: string | null;
  expense_date: string;
  status: string;
  created_by: string | null;
  receipt_url: string;
}

export interface ExpenseCategoryEntity extends BaseEntity {
  name: string;
  description: string;
  is_active: boolean;
}

export interface CashHandoverEntity extends BaseEntity {
  store_id: string | null;
  employee_id: string | null;
  handover_date: string;
  amount: number;
  handover_type: string;
  status: string;
  notes: string;
}

export interface PurchaseOrderEntity extends BaseEntity {
  order_number: string;
  supplier_id: string | null;
  store_id: string | null;
  order_date: string;
  expected_date: string;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  payment_type: string;
  payment_status: string;
  status: string;
  notes: string;
  created_by: string | null;
}

export interface PurchaseOrderItemEntity extends BaseEntity {
  purchase_order_id: string;
  product_id: string | null;
  product_name: string;
  barcode: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface PurchaseDeliveryEntity extends BaseEntity {
  delivery_number: string;
  purchase_order_id: string | null;
  supplier_id: string | null;
  store_id: string | null;
  delivery_date: string;
  received_date: string;
  received_by: string | null;
  status: string;
  notes: string;
}

export interface PurchaseDeliveryItemEntity extends BaseEntity {
  delivery_id: string;
  purchase_order_item_id: string | null;
  product_id: string | null;
  product_name: string;
  expected_quantity: number;
  received_quantity: number;
  condition_status: string;
  notes: string;
}

export interface ProductStockEntity extends BaseEntity {
  product_id: string;
  store_id: string;
  stock_quantity: number;
}

export interface StockTransactionEntity extends BaseEntity {
  product_id: string;
  store_id: string | null;
  transaction_type: string;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  unit_cost: number;
  total_cost: number;
  reference_number: string;
  supplier_name: string;
  notes: string;
  created_by: string | null;
}

export interface StockTransferEntity extends BaseEntity {
  transfer_number: string;
  from_store_id: string | null;
  to_store_id: string | null;
  status: string;
  notes: string;
  completed_at: string;
  reviewed_by: string | null;
  reviewed_at: string;
  review_notes: string;
}

export interface StockTransferItemEntity extends BaseEntity {
  transfer_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  notes: string;
}

export interface StockAdjustmentEntity extends BaseEntity {
  adjustment_number: string;
  product_id: string;
  store_id: string | null;
  adjustment_type: string;
  quantity_before: number;
  quantity_after: number;
  adjustment_quantity: number;
  reason: string;
  reference_number: string;
  created_by: string | null;
}

export interface StockCountSessionEntity extends BaseEntity {
  session_number: string;
  store_id: string | null;
  status: string;
  notes: string;
  counted_by: string | null;
  counted_at: string;
  reviewed_by: string | null;
  reviewed_at: string;
  rejection_reason: string;
}

export interface StockCountEntryEntity extends BaseEntity {
  session_id: string;
  product_id: string;
  system_quantity: number;
  counted_quantity: number;
  variance: number;
  variance_reason: string;
  is_counted: boolean;
  counted_notes: string;
}

export interface StockNotificationEntity extends BaseEntity {
  product_id: string;
  store_id: string | null;
  notification_type: string;
  title: string;
  message: string;
  quantity_before: number;
  quantity_after: number;
  threshold_level: number;
  is_read: boolean;
  is_resolved: boolean;
}

export interface OrderRequestEntity extends BaseEntity {
  request_number: string;
  store_id: string | null;
  status: string;
  notes: string;
  requested_by: string | null;
  approved_by: string | null;
  approved_at: string;
}

export interface OrderRequestItemEntity extends BaseEntity {
  request_id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
}

export interface BulkReceiveEntity extends BaseEntity {
  receive_number: string;
  store_id: string | null;
  supplier_name: string;
  notes: string;
  item_count: number;
  total_quantity: number;
  total_cost: number;
  created_by: string | null;
}

export interface EmployeeEntity extends BaseEntity {
  employee_code: string;
  full_name: string;
  phone: string;
  email: string;
  position_id: string | null;
  base_salary: number;
  store_id: string | null;
  user_id: string | null;
  hire_date: string;
  is_active: boolean;
  national_id: string;
  address: string;
  notes: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  bank_name: string;
  bank_account_number: string;
  bank_branch: string;
  tax_id: string;
  contract_type: string;
  profile_image_url: string;
  overtime_rate: number;
  vacation_balance: number;
  sick_leave_balance: number;
}

export interface EmployeePositionEntity extends BaseEntity {
  name_en: string;
  name_ar: string;
  code: string;
  description: string;
  base_salary_min: number;
  base_salary_max: number;
  commission_weight: number;
  requires_manager: boolean;
  is_active: boolean;
}

export interface EmployeeAttendanceEntity extends BaseEntity {
  employee_id: string;
  store_id: string | null;
  attendance_date: string;
  clock_in: string;
  clock_out: string;
  status: string;
  late_minutes: number;
  notes: string;
}

export interface EmployeeLeaveRequestEntity extends BaseEntity {
  employee_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string;
  status: string;
  approved_by: string | null;
}

export interface EmployeeFieldTripEntity extends BaseEntity {
  employee_id: string;
  store_id: string | null;
  trip_type: string;
  destination: string;
  purpose: string;
  client_name: string;
  client_phone: string;
  departure_time: string;
  return_time: string;
  status: string;
  notes: string;
  result_notes: string;
}

export interface EmployeeBonusEntity extends BaseEntity {
  employee_id: string;
  bonus_type: string;
  amount: number;
  reason: string;
  bonus_date: string;
  approval_status: string;
}

export interface EmployeeDeductionEntity extends BaseEntity {
  employee_id: string;
  deduction_type: string;
  amount: number;
  reason: string;
  deduction_date: string;
  approval_status: string;
}

export interface EmployeeAuditLogEntity extends BaseEntity {
  employee_id: string;
  action_type: string;
  field_name: string;
  old_value: string;
  new_value: string;
  change_date: string;
}

export interface EmployeePerformanceReviewEntity extends BaseEntity {
  employee_id: string;
  review_date: string;
  reviewer_id: string | null;
  rating: number;
  comments: string;
  goals: string;
}

export interface PayrollEntity extends BaseEntity {
  employee_id: string;
  period_start: string;
  period_end: string;
  base_salary: number;
  commission_amount: number;
  bonus_amount: number;
  overtime_amount: number;
  gross_pay: number;
  deduction_total: number;
  tax_deduction: number;
  net_pay: number;
  status: string;
  payment_date: string;
  payment_method: string;
  notes: string;
}

export interface TaskEntity extends BaseEntity {
  title: string;
  description: string;
  status: string;
  priority: string;
  assigned_to: string | null;
  assigned_name: string;
  created_by: string | null;
  creator_name: string;
  due_date: string;
  category: string;
  notes: string;
  progress: number;
}

export interface CommissionPeriodEntity extends BaseEntity {
  name: string;
  start_date: string;
  end_date: string;
  target_amount: number;
  is_active: boolean;
}

export interface CommissionCalculationEntity extends BaseEntity {
  employee_id: string;
  period_id: string;
  employee_sales: number;
  total_store_sales: number;
  team_target: number;
  employee_target_share: number;
  team_achievement_pct: number;
  commission_rate: number;
  gross_commission: number;
  weight: number;
  total_weights: number;
  split_pct: number;
  split_commission: number;
  stock_shortage_deduction: number;
  net_commission: number;
  total_payable: number;
  status: string;
}

export interface JournalEntryEntity extends BaseEntity {
  entry_number: string;
  entry_date: string;
  description: string;
  reference_number: string;
  reference_type: string;
  total_debit: number;
  total_credit: number;
  status: string;
  created_by: string | null;
}

export interface JournalEntryLineEntity extends BaseEntity {
  entry_id: string;
  account_id: string;
  account_name: string;
  debit_amount: number;
  credit_amount: number;
  description: string;
  line_number: number;
}

export interface ChartOfAccountEntity extends BaseEntity {
  account_code: string;
  account_name: string;
  account_name_ar: string;
  account_type: string;
  level: number;
  balance_type: string;
  normal_balance: string;
  current_balance: number;
  is_active: boolean;
  parent_account_id: string | null;
}

export interface SupplierAccountEntity extends BaseEntity {
  supplier_id: string;
  opening_balance: number;
  current_balance: number;
  total_purchases: number;
  total_paid: number;
  total_credit: number;
  credit_limit: number;
}

export interface SupplierInvoiceEntity extends BaseEntity {
  invoice_number: string;
  purchase_order_id: string | null;
  supplier_id: string;
  invoice_date: string;
  due_date: string;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  payment_status: string;
}

export interface SupplierPaymentEntity extends BaseEntity {
  payment_number: string;
  supplier_id: string;
  invoice_id: string | null;
  purchase_order_id: string | null;
  payment_date: string;
  amount: number;
  payment_method: string;
  reference_number: string;
  notes: string;
}

export interface UserRoleEntity extends BaseEntity {
  user_id: string;
  store_id: string | null;
  role: string;
  name: string;
  full_name: string;
  phone: string;
  is_active: boolean;
  is_super_admin: boolean;
  is_hidden: boolean;
}

export interface CompanySettingEntity extends BaseEntity {
  company_name: string;
  company_address: string;
  company_phone: string;
  company_email: string;
  company_tax_number: string;
  receipt_footer: string;
  default_print_format: string;
  logo_url: string;
}

export interface PurchaseNotificationEntity extends BaseEntity {
  notification_type: string;
  title: string;
  message: string;
  reference_id: string;
  reference_type: string;
  recipient_store_id: string;
  recipient_user_id: string;
  is_read: boolean;
  read_at: string;
}

export interface ReconciliationEntity extends BaseEntity {
  branch_id: string | null;
  reconciliation_date: string;
  cashier_id: string | null;
  system_cash_sales: number;
  system_card_sales: number;
  system_transfer_sales: number;
  system_wallet_sales: number;
  system_installment_collections: number;
  system_total_collected: number;
  actual_cash_remitted: number;
  actual_card_remitted: number;
  actual_transfer_remitted: number;
  actual_wallet_remitted: number;
  actual_total_remitted: number;
  cash_difference: number;
  card_difference: number;
  transfer_difference: number;
  wallet_difference: number;
  total_difference: number;
  difference_percentage: number;
  status: string;
  notes: string;
  prepared_by: string | null;
  prepared_at: string;
  verified_by: string | null;
  verified_at: string;
  approved_by: string | null;
  approved_at: string;
  rejection_reason: string;
}

export interface PriceTypeEntity extends BaseEntity {
  name_en: string;
  name_ar: string;
  code: string;
}

export interface ProductPriceEntity extends BaseEntity {
  product_id: string;
  price_type_id: number;
  price_type_code: string;
  price: number;
  cost_price: number;
}

export interface UserProfileEntity {
  id: string;
  full_name: string;
  email: string;
  name?: string;
}

export interface ImageEntity extends BaseEntity {
  local_path: string;
  cloudinary_url: string;
  public_id: string;
  mime_type: string;
  file_size: number;
  upload_status: UploadStatus;
  upload_attempts: number;
  reference_type: string;
  reference_id: string;
}

export interface LicenseEntity {
  id?: number;
  license_key: string;
  customer_name: string;
  customer_email: string;
  max_devices: number;
  expiry_date: string | null;
  is_active: boolean;
  is_revoked: boolean;
  device_fingerprint: string;
  device_name: string;
  activated_at: string;
  last_validated_at: string;
  grace_period_start: string | null;
  offline_grace_days: number;
}

export interface GlobalSettingEntity {
  key: string;
  value: unknown;
}

export interface SyncLogEntity {
  id?: number;
  table: string;
  operation: string;
  entity_id: string;
  status: 'success' | 'failed';
  error_message: string;
  created_at: number;
  server_version: number;
  local_version: number;
}

export interface SyncQueueEntity {
  id?: number;
  table: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  entity_id: string;
  data: unknown;
  filter: Record<string, unknown>;
  priority: number;
  created_at: number;
  retries: number;
  max_retries: number;
  last_error: string;
}

export const TABLES = {
  PRODUCTS: 'products',
  CATEGORIES: 'categories',
  STORES: 'stores',
  CUSTOMERS: 'customers',
  SUPPLIERS: 'suppliers',
  SALES: 'sales',
  SALE_ITEMS: 'sale_items',
  SALES_RETURNS: 'sales_returns',
  RETURN_ITEMS: 'return_items',
  INSTALLMENTS: 'installments',
  INSTALLMENT_PAYMENTS: 'installment_payments',
  PAYMENT_METHODS: 'payment_methods',
  EXPENSES: 'expenses',
  EXPENSE_CATEGORIES: 'expense_categories',
  CASH_HANDOVERS: 'cash_handovers',
  PURCHASE_ORDERS: 'purchase_orders',
  PURCHASE_ORDER_ITEMS: 'purchase_order_items',
  PURCHASE_DELIVERIES: 'purchase_deliveries',
  PURCHASE_DELIVERY_ITEMS: 'purchase_delivery_items',
  PRODUCT_STOCK: 'product_stock',
  STOCK_TRANSACTIONS: 'stock_transactions',
  STOCK_TRANSFERS: 'stock_transfers',
  STOCK_TRANSFER_ITEMS: 'stock_transfer_items',
  STOCK_ADJUSTMENTS: 'stock_adjustments',
  STOCK_COUNT_SESSIONS: 'stock_count_sessions',
  STOCK_COUNT_ENTRIES: 'stock_count_entries',
  STOCK_NOTIFICATIONS: 'stock_notifications',
  ORDER_REQUESTS: 'order_requests',
  ORDER_REQUEST_ITEMS: 'order_request_items',
  BULK_RECEIVES: 'bulk_receives',
  EMPLOYEES: 'employees',
  EMPLOYEE_POSITIONS: 'employee_positions',
  EMPLOYEE_ATTENDANCE: 'employee_attendance',
  EMPLOYEE_LEAVE_REQUESTS: 'employee_leave_requests',
  EMPLOYEE_FIELD_TRIPS: 'employee_field_trips',
  EMPLOYEE_BONUSES: 'employee_bonuses',
  EMPLOYEE_DEDUCTIONS: 'employee_deductions',
  EMPLOYEE_AUDIT_LOG: 'employee_audit_log',
  EMPLOYEE_PERFORMANCE_REVIEWS: 'employee_performance_reviews',
  PAYROLL: 'payroll',
  TASKS: 'tasks',
  COMMISSION_PERIODS: 'commission_periods',
  COMMISSION_CALCULATIONS: 'commission_calculations',
  JOURNAL_ENTRIES: 'journal_entries',
  JOURNAL_ENTRY_LINES: 'journal_entry_lines',
  CHART_OF_ACCOUNTS: 'chart_of_accounts',
  SUPPLIER_ACCOUNTS: 'supplier_accounts',
  SUPPLIER_INVOICES: 'supplier_invoices',
  SUPPLIER_PAYMENTS: 'supplier_payments',
  USER_ROLES: 'user_roles',
  COMPANY_SETTINGS: 'company_settings',
  PURCHASE_NOTIFICATIONS: 'purchase_notifications',
  RECONCILIATIONS: 'reconciliations',
  PRICE_TYPES: 'price_types',
  PRODUCT_PRICES: 'product_prices',
  IMAGES: 'images',
  LICENSES: 'licenses',
  GLOBAL_SETTINGS: 'global_settings',
} as const;

export type TableName = typeof TABLES[keyof typeof TABLES];
