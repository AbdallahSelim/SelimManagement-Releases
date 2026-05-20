/**
 * Daily Reconciliation Report - Custom Hook
 * Version: 1.0
 * Date: 2026-03-18
 */

import { useState, useCallback, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import type {
  ReconciliationFilters,
  ReconciliationReportResponse,
  TransactionDetail,
  VarianceItem,
  PaymentMethodBreakdown,
  ApprovalInfo,
  ReconciliationStatus,
  PaymentMethod,
  VarianceType
} from '../types/reconciliation';

interface UseReconciliationReportOptions {
  autoFetch?: boolean;
}

interface UseReconciliationReportReturn {
  // Data
  report: ReconciliationReportResponse | null;
  transactions: TransactionDetail[];
  variances: VarianceItem[];
  
  // Loading states
  isLoading: boolean;
  isLoadingTransactions: boolean;
  isLoadingVariances: boolean;
  
  // Error states
  error: string | null;
  
  // Filter state
  filters: ReconciliationFilters;
  
  // Actions
  setFilters: (filters: ReconciliationFilters) => void;
  fetchReport: () => Promise<void>;
  fetchTransactions: (page?: number) => Promise<void>;
  fetchVariances: () => Promise<void>;
  
  // Approval actions
  verifyReconciliation: (notes?: string) => Promise<void>;
  approveReconciliation: (notes?: string) => Promise<void>;
  rejectReconciliation: (reason: string) => Promise<void>;
  
  // Export actions
  exportToPDF: () => void;
  exportToExcel: () => void;
  exportToCSV: () => void;
}

const DEFAULT_FILTERS: ReconciliationFilters = {
  dateFrom: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
  dateTo: new Date().toISOString().split('T')[0],
  branchId: null,
  userId: null,
  paymentMethods: [],
  status: 'all'
};

export function useReconciliationReport(
  options: UseReconciliationReportOptions = {}
): UseReconciliationReportReturn {
  const { autoFetch = true } = options;
  
  // State
  const [report, setReport] = useState<ReconciliationReportResponse | null>(null);
  const [transactions, setTransactions] = useState<TransactionDetail[]>([]);
  const [variances, setVariances] = useState<VarianceItem[]>([]);
  
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingTransactions, setIsLoadingTransactions] = useState(false);
  const [isLoadingVariances, setIsLoadingVariances] = useState(false);
  
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<ReconciliationFilters>(DEFAULT_FILTERS);
  
  // Fetch main report data
  const fetchReport = useCallback(async () => {
    if (!filters.branchId || !filters.dateFrom || !filters.dateTo) {
      setError('Please select a branch and date range');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      const { data, error: fetchError } = await supabase
        .rpc('get_daily_reconciliation_report', {
          p_branch_id: filters.branchId,
          p_date_from: filters.dateFrom,
          p_date_to: filters.dateTo,
          p_user_id: filters.userId
        });
      
      if (fetchError) throw fetchError;
      
      if (data && data.length > 0) {
        setReport(data[0]);
      } else {
        setReport(null);
      }
    } catch (err: any) {
      console.error('Error fetching reconciliation report:', err);
      setError(err.message || 'Failed to load report');
    } finally {
      setIsLoading(false);
    }
  }, [filters.branchId, filters.dateFrom, filters.dateTo, filters.userId]);
  
  // Fetch transaction details
  const fetchTransactions = useCallback(async (page: number = 1) => {
    if (!filters.branchId || !filters.dateFrom) return;
    
    setIsLoadingTransactions(true);
    
    try {
      const pageSize = 25;
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      
      const { data, error: fetchError } = await supabase
        .rpc('get_reconciliation_transactions', {
          p_branch_id: filters.branchId,
          p_date: filters.dateFrom
        })
        .select('*')
        .range(from, to);
      
      if (fetchError) throw fetchError;
      
      const mappedTransactions: TransactionDetail[] = (data || []).map((t: any) => ({
        id: t.transaction_id,
        invoice_number: t.invoice_number,
        transaction_time: t.transaction_time,
        payment_method: t.payment_method as PaymentMethod,
        system_amount: parseFloat(t.system_amount),
        actual_amount: parseFloat(t.actual_amount),
        difference: parseFloat(t.difference),
        status: t.status as VarianceType,
        customer_name: t.customer_name
      }));
      
      setTransactions(mappedTransactions);
    } catch (err: any) {
      console.error('Error fetching transactions:', err);
    } finally {
      setIsLoadingTransactions(false);
    }
  }, [filters.branchId, filters.dateFrom]);
  
  // Fetch variance analysis
  const fetchVariances = useCallback(async () => {
    if (!filters.branchId || !filters.dateFrom) return;
    
    setIsLoadingVariances(true);
    
    try {
      const { data, error: fetchError } = await supabase
        .rpc('get_variance_analysis', {
          p_branch_id: filters.branchId,
          p_date: filters.dateFrom
        });
      
      if (fetchError) throw fetchError;
      
      const mappedVariances: VarianceItem[] = (data || []).map((v: any) => ({
        varianceType: v.variance_type as VarianceType,
        transactionId: v.transaction_id,
        invoiceNumber: v.invoice_number,
        paymentMethod: v.payment_method as PaymentMethod,
        systemAmount: parseFloat(v.system_amount),
        actualAmount: parseFloat(v.actual_amount),
        varianceAmount: parseFloat(v.variance_amount),
        transactionTime: v.transaction_time
      }));
      
      setVariances(mappedVariances);
    } catch (err: any) {
      console.error('Error fetching variances:', err);
    } finally {
      setIsLoadingVariances(false);
    }
  }, [filters.branchId, filters.dateFrom]);
  
  // Verify reconciliation
  const verifyReconciliation = useCallback(async (notes?: string) => {
    if (!report) return;
    
    try {
      const { error: verifyError } = await supabase.rpc('approve_reconciliation', {
        p_reconciliation_id: report.id,
        p_approver_id: (await supabase.auth.getUser()).data.user?.id,
        p_approval_level: 'verify',
        p_notes: notes
      });
      
      if (verifyError) throw verifyError;
      
      // Refresh report after verification
      await fetchReport();
    } catch (err: any) {
      console.error('Error verifying reconciliation:', err);
      throw err;
    }
  }, [report, fetchReport]);
  
  // Approve reconciliation
  const approveReconciliation = useCallback(async (notes?: string) => {
    if (!report) return;
    
    try {
      const { error: approveError } = await supabase.rpc('approve_reconciliation', {
        p_reconciliation_id: report.id,
        p_approver_id: (await supabase.auth.getUser()).data.user?.id,
        p_approval_level: 'approve',
        p_notes: notes
      });
      
      if (approveError) throw approveError;
      
      // Refresh report after approval
      await fetchReport();
    } catch (err: any) {
      console.error('Error approving reconciliation:', err);
      throw err;
    }
  }, [report, fetchReport]);
  
  // Reject reconciliation
  const rejectReconciliation = useCallback(async (reason: string) => {
    if (!report) return;
    
    try {
      const { error: rejectError } = await supabase.rpc('approve_reconciliation', {
        p_reconciliation_id: report.id,
        p_approver_id: (await supabase.auth.getUser()).data.user?.id,
        p_approval_level: 'reject',
        p_rejection_reason: reason
      });
      
      if (rejectError) throw rejectError;
      
      // Refresh report after rejection
      await fetchReport();
    } catch (err: any) {
      console.error('Error rejecting reconciliation:', err);
      throw err;
    }
  }, [report, fetchReport]);
  
  // Export functions (placeholder - implement with actual export library)
  const exportToPDF = useCallback(() => {
    console.log('Exporting to PDF...');
    // Implementation: Use jspdf or similar library
  }, []);
  
  const exportToExcel = useCallback(() => {
    console.log('Exporting to Excel...');
    // Implementation: Use xlsx library
  }, []);
  
  const exportToCSV = useCallback(() => {
    console.log('Exporting to CSV...');
    // Implementation: Generate CSV string and download
  }, []);
  
  // Auto-fetch on mount if enabled
  useEffect(() => {
    if (autoFetch && filters.branchId) {
      fetchReport();
      fetchTransactions();
      fetchVariances();
    }
  }, [autoFetch, filters.branchId, filters.dateFrom, filters.dateTo]);
  
  return {
    // Data
    report,
    transactions,
    variances,
    
    // Loading states
    isLoading,
    isLoadingTransactions,
    isLoadingVariances,
    
    // Error state
    error,
    
    // Filter state
    filters,
    setFilters,
    
    // Actions
    fetchReport,
    fetchTransactions,
    fetchVariances,
    
    // Approval actions
    verifyReconciliation,
    approveReconciliation,
    rejectReconciliation,
    
    // Export actions
    exportToPDF,
    exportToExcel,
    exportToCSV
  };
}

export default useReconciliationReport;
