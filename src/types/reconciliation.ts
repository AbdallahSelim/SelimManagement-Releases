/**
 * Daily Reconciliation Report - TypeScript Types & Interfaces
 * Version: 1.0
 * Date: 2026-03-18
 */

// =============================================
// ENUM TYPES
// =============================================

export enum PaymentMethod {
  CASH = 'cash',
  CARD = 'card',
  TRANSFER = 'transfer',
  WALLET = 'wallet',
  INSTALLMENT = 'installment'
}

export enum ReconciliationStatus {
  PENDING = 'pending',
  RECONCILED = 'reconciled',
  DISCREPANCY = 'discrepancy',
  PENDING_REVIEW = 'pending_review',
  APPROVED = 'approved'
}

export enum VarianceType {
  SHORTAGE = 'shortage',
  SURPLUS = 'surplus',
  MATCHED = 'matched'
}

export enum ApprovalLevel {
  VERIFY = 'verify',
  APPROVE = 'approve',
  REJECT = 'reject'
}

// =============================================
// CORE INTERFACES
// =============================================

export interface ReconciliationRecord {
  id: string;
  branch_id: string;
  reconciliation_date: string;
  cashier_id: string;
  
  // System calculated amounts
  system_cash_sales: number;
  system_card_sales: number;
  system_transfer_sales: number;
  system_wallet_sales: number;
  system_installment_collections: number;
  system_total_collected: number;
  
  // Actual remitted amounts
  actual_cash_remitted: number;
  actual_card_remitted: number;
  actual_transfer_remitted: number;
  actual_wallet_remitted: number;
  actual_total_remitted: number;
  
  // Differences
  cash_difference: number;
  card_difference: number;
  transfer_difference: number;
  wallet_difference: number;
  total_difference: number;
  difference_percentage: number;
  
  // Status
  status: ReconciliationStatus;
  notes: string;
  
  // Approval workflow
  prepared_by?: string;
  prepared_at?: string;
  verified_by?: string;
  verified_at?: string;
  approved_by?: string;
  approved_at?: string;
  rejection_reason?: string;
  
  // Timestamps
  created_at: string;
  updated_at: string;
}

export interface TransactionDetail {
  id: string;
  invoice_number: string;
  transaction_time: string;
  payment_method: PaymentMethod;
  system_amount: number;
  actual_amount: number;
  difference: number;
  status: VarianceType;
  customer_name?: string;
}

export interface PaymentMethodBreakdown {
  method: PaymentMethod;
  systemAmount: number;
  actualAmount: number;
  difference: number;
  transactionCount: number;
}

export interface VarianceItem {
  varianceType: VarianceType;
  transactionId: string;
  invoiceNumber: string;
  paymentMethod: PaymentMethod;
  systemAmount: number;
  actualAmount: number;
  varianceAmount: number;
  transactionTime: string;
}

export interface ApprovalInfo {
  preparedBy: string;
  preparedAt: string;
  preparedByRole?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  verifiedByRole?: string;
  approvedBy?: string;
  approvedAt?: string;
  approvedByRole?: string;
  notes?: string;
  rejectionReason?: string;
}

// =============================================
// FILTER INTERFACES
// =============================================

export interface ReconciliationFilters {
  dateFrom: string;
  dateTo: string;
  branchId: string | null;
  userId: string | null;
  paymentMethods: PaymentMethod[];
  status: ReconciliationStatus | 'all';
}

// =============================================
// API RESPONSE TYPES
// =============================================

export interface ReconciliationReportResponse {
  id?: string;
  reconciliation_date: string;
  branch_name: string;
  cashier_name: string;
  system_amount: number;
  actual_amount: number;
  difference: number;
  difference_percentage: number;
  overall_status: ReconciliationStatus;
  transaction_count: number;
  
  // Payment breakdown
  system_cash: number;
  actual_cash: number;
  cash_difference: number;
  
  system_card: number;
  actual_card: number;
  card_difference: number;
  
  system_transfer: number;
  actual_transfer: number;
  transfer_difference: number;
  
  system_wallet: number;
  actual_wallet: number;
  wallet_difference: number;
  
  // Approval
  prepared_by: string;
  prepared_at: string;
  verified_by?: string;
  verified_at?: string;
  approved_by?: string;
  approved_at?: string;
  notes?: string;
}

export interface TransactionListResponse {
  transactions: TransactionDetail[];
  totalCount: number;
  page: number;
  pageSize: number;
}

// =============================================
// COMPONENT PROP TYPES
// =============================================

export interface ReportHeaderProps {
  branchName: string;
  period: { from: string; to: string };
  cashierName: string;
  reportId: string;
  generatedAt: string;
  onPrint?: () => void;
  onExport?: (format: 'pdf' | 'excel' | 'csv') => void;
  onRefresh?: () => void;
}

export interface ExecutiveSummaryProps {
  systemTotal: number;
  actualTotal: number;
  difference: number;
  differencePercentage: number;
  transactionCount: number;
  status: ReconciliationStatus;
}

export interface PaymentMethodTableProps {
  breakdown: PaymentMethodBreakdown[];
  onMethodClick?: (method: PaymentMethod) => void;
}

export interface VarianceAnalysisProps {
  shortages: VarianceItem[];
  surpluses: VarianceItem[];
  matchedCount: number;
  onTransactionClick?: (transactionId: string) => void;
}

export interface TransactionTableProps {
  transactions: TransactionDetail[];
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange?: (page: number) => void;
  onTransactionClick?: (transaction: TransactionDetail) => void;
  onSort?: (column: string, direction: 'asc' | 'desc') => void;
}

export interface ApprovalWorkflowProps {
  approval: ApprovalInfo;
  currentUserRole: 'cashier' | 'supervisor' | 'manager';
  canVerify: boolean;
  canApprove: boolean;
  onVerify?: (notes?: string) => Promise<void>;
  onApprove?: (notes?: string) => Promise<void>;
  onReject?: (reason: string) => Promise<void>;
}

export interface FilterPanelProps {
  filters: ReconciliationFilters;
  branches: { id: string; name: string }[];
  users: { id: string; name: string }[];
  onFilterChange: (filters: ReconciliationFilters) => void;
  onReset?: () => void;
  onSavePreset?: (name: string) => void;
}

// =============================================
// HELPER FUNCTIONS
// =============================================

/**
 * Format currency value
 */
export const formatCurrency = (amount: number, currency: string = 'N$'): string => {
  return `${currency} ${amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
};

/**
 * Format percentage
 */
export const formatPercentage = (value: number): string => {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
};

/**
 * Determine status color
 */
export const getStatusColor = (status: ReconciliationStatus): string => {
  switch (status) {
    case ReconciliationStatus.RECONCILED:
    case ReconciliationStatus.APPROVED:
      return 'green';
    case ReconciliationStatus.DISCREPANCY:
      return 'red';
    case ReconciliationStatus.PENDING_REVIEW:
      return 'amber';
    case ReconciliationStatus.PENDING:
    default:
      return 'gray';
  }
};

/**
 * Determine variance color
 */
export const getVarianceColor = (difference: number): 'green' | 'red' | 'gray' => {
  if (difference === 0) return 'green';
  if (difference > 0) return 'green';
  return 'red';
};

/**
 * Determine variance type label
 */
export const getVarianceLabel = (difference: number): string => {
  if (difference === 0) return 'Matched';
  if (difference > 0) return 'Surplus';
  return 'Shortage';
};

/**
 * Calculate total from payment method breakdown
 */
export const calculateTotal = (
  breakdown: PaymentMethodBreakdown[],
  field: 'systemAmount' | 'actualAmount' | 'difference'
): number => {
  return breakdown.reduce((sum, item) => sum + item[field], 0);
};

/**
 * Validate filters
 */
export const validateFilters = (filters: ReconciliationFilters): string[] => {
  const errors: string[] = [];
  
  if (!filters.dateFrom) {
    errors.push('Date From is required');
  }
  
  if (!filters.dateTo) {
    errors.push('Date To is required');
  }
  
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    errors.push('Date From must be before Date To');
  }
  
  if (!filters.branchId) {
    errors.push('Branch is required');
  }
  
  return errors;
};

// =============================================
// CONSTANTS
// =============================================

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  [PaymentMethod.CASH]: 'Cash',
  [PaymentMethod.CARD]: 'Card',
  [PaymentMethod.TRANSFER]: 'Bank Transfer',
  [PaymentMethod.WALLET]: 'Mobile Wallet',
  [PaymentMethod.INSTALLMENT]: 'Installment'
};

export const STATUS_LABELS: Record<ReconciliationStatus, string> = {
  [ReconciliationStatus.PENDING]: 'Pending',
  [ReconciliationStatus.RECONCILED]: 'Balanced',
  [ReconciliationStatus.DISCREPANCY]: 'Discrepancy',
  [ReconciliationStatus.PENDING_REVIEW]: 'Pending Review',
  [ReconciliationStatus.APPROVED]: 'Approved'
};

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_DATE_RANGE_DAYS = 90;
export const TOLERANCE_PERCENTAGE = 0.01;
