import React, { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import {
  Users, Calendar, DollarSign, TrendingUp, TrendingDown,
  Loader2, Building2, CheckCircle, AlertTriangle, Clock,
  Filter, Download, Banknote, CreditCard, Wallet, RotateCcw,
  ArrowRightLeft, ChevronDown, ChevronUp, RefreshCw, Lock
} from 'lucide-react';

// ==================== TYPES ====================
interface SessionRow {
  entity_id: string;
  entity_name: string;
  opening_balance: number;
  cash_sales: number;
  card_sales: number;
  transfer_sales: number;
  installment_down_payments: number;
  total_sales: number;
  cash_collections: number;
  card_collections: number;
  transfer_collections: number;
  total_collections: number;
  total_expenses: number;
  total_returns: number;
  actual_deposit: number;
  expected_deposit: number;
  closing_balance: number;
  sales_count: number;
  collections_count: number;
  expenses_count: number;
  returns_count: number;
  status: string;
}

interface Employee {
  id: string;
  full_name: string;
  store_id?: string;
}

interface Store {
  id: string;
  name_en: string;
}

type GroupBy = 'employee' | 'store';

// ==================== COMPONENT ====================
export default function EmployeeDailyReport() {
  const { userProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedEmployee, setSelectedEmployee] = useState<string>('');
  const [selectedStore, setSelectedStore] = useState<string>('');
  const [groupBy, setGroupBy] = useState<GroupBy>('employee');
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const isEmployee = userProfile?.role === 'employee';
  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  // ==================== FETCH REFERENCES ====================
  const fetchEmployees = async () => {
    try {
      let data = await db.user_roles
        .filter(r => !r.deleted_at)
        .toArray();
      data.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      if (data) setEmployees(data.map(d => ({ id: d.id, full_name: d.name, store_id: d.store_id })));
    } catch {
      // Fallback: get unique employees from sales
      const salesUsers = await db.sales
        .filter(s => s.created_by !== null && !s.deleted_at)
        .toArray();
      if (salesUsers) {
        const uniqueIds = [...new Set(salesUsers.map(s => s.created_by))];
        setEmployees(uniqueIds.map(id => ({ id, full_name: `Employee ${id.slice(0, 8)}` })));
      }
    }
  };

  const fetchStores = async () => {
    try {
      let data = await db.stores
        .filter(s => s.is_active === true && !s.deleted_at)
        .toArray();
      data.sort((a, b) => (a.name_en || '').localeCompare(b.name_en || ''));
      setStores(data || []);
    } catch (err) {
      console.error('Error fetching stores:', err);
    }
  };

  // ==================== CORE CALCULATION ====================
  const calculateSessionData = async () => {
    setLoading(true);
    try {
      const results: SessionRow[] = [];
      const dateStart = selectedDate;
      const dateEnd = new Date(new Date(selectedDate).getTime() + 86400000).toISOString();

      // Determine the effective store for non-admin users
      const effectiveStoreId = !isAdmin ? userProfile?.store_id : selectedStore || null;

      if (groupBy === 'employee') {
        // ===== GROUP BY EMPLOYEE =====
        let empsToProcess = selectedEmployee
          ? employees.filter(e => e.id === selectedEmployee)
          : employees;

        // For non-admin, only show employees in their store
        if (!isAdmin && userProfile?.store_id) {
          empsToProcess = empsToProcess.filter(e => e.store_id === userProfile.store_id || !e.store_id);
        }

        // If no employees loaded, try to discover from today's sales
        if (empsToProcess.length === 0) {
          const salesUsers = await db.sales
            .filter(s => s.created_by !== null && !s.deleted_at && s.created_at >= dateStart && s.created_at < dateEnd)
            .toArray();
          if (salesUsers && salesUsers.length > 0) {
            const uniqueIds = [...new Set(salesUsers.map(s => s.created_by))];
            for (const empId of uniqueIds) {
              empsToProcess.push({ id: empId, full_name: `Employee ${empId.slice(0, 8)}` });
            }
          }
        }

        for (const emp of empsToProcess) {
          const row = await calculateForEntity('employee', emp.id, emp.full_name, effectiveStoreId, dateStart, dateEnd);
          if (row) results.push(row);
        }
      } else {
        // ===== GROUP BY STORE =====
        let storesToProcess = selectedStore
          ? stores.filter(s => s.id === selectedStore)
          : stores;

        // Non-admin: only their store
        if (!isAdmin && userProfile?.store_id) {
          storesToProcess = storesToProcess.filter(s => s.id === userProfile.store_id);
        }

        for (const store of storesToProcess) {
          const row = await calculateForEntity('store', store.id, store.name_en, store.id, dateStart, dateEnd);
          if (row) results.push(row);
        }
      }

      setRows(results);
    } catch (err) {
      console.error('Error calculating session data:', err);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const calculateForEntity = async (
    type: 'employee' | 'store',
    entityId: string,
    entityName: string,
    storeId: string | null | undefined,
    dateStart: string,
    dateEnd: string
  ): Promise<SessionRow | null> => {
    const isEmp = type === 'employee';

    // ===== HISTORICAL DATA (before selected date) for Opening Balance =====
    const openingBalance = await calculateOpeningBalance(type, entityId, storeId, dateStart);

    // ===== TODAY'S SALES =====
    // Include both 'completed' (fully paid) and 'partial' (down payment collected for installments) sales
    const salesData = await db.sales
      .filter(s => ['completed', 'partial'].includes(s.status) && s.created_at >= dateStart && s.created_at < dateEnd && (!isEmp || s.created_by === entityId) && (!storeId || s.store_id === storeId) && !s.deleted_at)
      .toArray();

    // ===== TODAY'S COLLECTIONS =====
    const paymentsData = await db.installment_payments
      .filter(p => p.payment_date >= dateStart && p.payment_date < dateEnd && (!isEmp || p.received_by === entityId) && (!storeId || p.store_id === storeId) && !p.deleted_at)
      .toArray();

    // ===== TODAY'S EXPENSES =====
    const expensesData = await db.expenses
      .filter(e => e.status === 'approved' && e.expense_date === dateStart && (!isEmp || e.created_by === entityId) && (!storeId || e.store_id === storeId) && !e.deleted_at)
      .toArray();

    // ===== TODAY'S RETURNS =====
    const returnsData = await db.sales_returns
      .filter(r => r.created_at >= dateStart && r.created_at < dateEnd && (!isEmp || r.created_by === entityId) && (!storeId || r.store_id === storeId) && !r.deleted_at)
      .toArray();

    // ===== TODAY'S HANDOVERS =====
    const handoversData = await db.cash_handovers
      .filter(h => h.handover_date === dateStart && (!isEmp || h.employee_id === entityId) && (!storeId || h.store_id === storeId) && !h.deleted_at)
      .toArray();

    // ===== CALCULATE =====
    // For cash sales (non-installment), only count fully completed sales
    const cashSales = salesData?.filter(s => {
      return s.sale_type !== 'installment' && s.status === 'completed';
    }).reduce((sum, s) => sum + (s.total_amount || 0), 0) || 0;
    
    const cardSales = salesData?.filter(s => {
      const pm = (s.payment_method || '').toLowerCase().trim();
      return pm === 'card' && s.sale_type !== 'installment' && s.status === 'completed';
    }).reduce((sum, s) => sum + (s.total_amount || 0), 0) || 0;
    
    const transferSales = salesData?.filter(s => {
      const pm = (s.payment_method || '').toLowerCase().trim();
      return pm === 'transfer' && s.sale_type !== 'installment' && s.status === 'completed';
    }).reduce((sum, s) => sum + (s.total_amount || 0), 0) || 0;
    
    const installmentDownPayments = salesData?.filter(s => s.sale_type === 'installment').reduce((sum, s) => sum + (s.down_payment || 0), 0) || 0;
    const totalSales = (salesData?.reduce((sum, s) => sum + (s.total_amount || 0), 0) || 0);
    const salesCount = salesData?.length || 0;

    const cashCollections = paymentsData?.filter(p => {
      const pm = (p.payment_method || '').toLowerCase().trim();
      return pm === 'cash' || pm === 'card' || pm === 'transfer';
    }).reduce((sum, p) => sum + (p.amount || 0), 0) || 0;
    
    const cardCollections = paymentsData?.filter(p => {
      const pm = (p.payment_method || '').toLowerCase().trim();
      return pm === 'card';
    }).reduce((sum, p) => sum + (p.amount || 0), 0) || 0;
    
    const transferCollections = paymentsData?.filter(p => (p.payment_method || '').toLowerCase().trim() === 'transfer').reduce((sum, p) => sum + (p.amount || 0), 0) || 0;
    const totalCollections = paymentsData?.reduce((sum, p) => sum + (p.amount || 0), 0) || 0;
    const collectionsCount = paymentsData?.length || 0;

    const totalExpenses = expensesData?.reduce((sum, e) => sum + (e.amount || 0), 0) || 0;
    const expensesCount = expensesData?.length || 0;

    const totalReturns = returnsData?.reduce((sum, r) => sum + (r.total_amount || 0), 0) || 0;
    const returnsCount = returnsData?.length || 0;

    const actualDeposit = handoversData?.reduce((sum, h) => sum + (h.amount || 0), 0) || 0;

    // Expected = Cash Sales + Cash Collections + Installment Down Payments (cash) - Expenses - Returns
    const expectedDeposit = cashSales + cashCollections + installmentDownPayments - totalExpenses - totalReturns;

    // Closing Balance = Opening Balance + Expected Deposit - Actual Deposit (handovers)
    const closingBalance = openingBalance + expectedDeposit - actualDeposit;

    const hasActivity = salesCount > 0 || collectionsCount > 0 || expensesCount > 0 ||
      returnsCount > 0 || actualDeposit > 0 || openingBalance !== 0;

    if (!hasActivity) return null;

    // Determine status
    const diff = actualDeposit - expectedDeposit;
    let status = 'pending';
    if (actualDeposit > 0) {
      if (Math.abs(diff) <= 1) status = 'reconciled';
      else if (diff > 0) status = 'surplus';
      else status = 'deficit';
    }

    return {
      entity_id: entityId,
      entity_name: entityName,
      opening_balance: openingBalance,
      cash_sales: cashSales,
      card_sales: cardSales,
      transfer_sales: transferSales,
      installment_down_payments: installmentDownPayments,
      total_sales: totalSales,
      cash_collections: cashCollections,
      card_collections: cardCollections,
      transfer_collections: transferCollections,
      total_collections: totalCollections,
      total_expenses: totalExpenses,
      total_returns: totalReturns,
      actual_deposit: actualDeposit,
      expected_deposit: expectedDeposit,
      closing_balance: closingBalance,
      sales_count: salesCount,
      collections_count: collectionsCount,
      expenses_count: expensesCount,
      returns_count: returnsCount,
      status,
    };
  };

  // ===== Opening Balance = all historical cash in - cash out - previous handovers =====
  const calculateOpeningBalance = async (
    type: 'employee' | 'store',
    entityId: string,
    storeId: string | null | undefined,
    beforeDate: string
  ): Promise<number> => {
    const isEmp = type === 'employee';

    // Historical cash sales (include completed and partial for down payments)
    const hSales = await db.sales
      .filter(s => ['completed', 'partial'].includes(s.status) && s.created_at < beforeDate && (!isEmp || s.created_by === entityId) && (!storeId || s.store_id === storeId) && !s.deleted_at)
      .toArray();

    const histCashSales = hSales?.filter(s => {
      return s.sale_type !== 'installment' && s.status === 'completed';
    }).reduce((sum, s) => sum + (s.total_amount || 0), 0) || 0;
    const histInstDownPay = hSales?.filter(s => s.sale_type === 'installment' && s.status === 'partial').reduce((sum, s) => sum + (s.down_payment || 0), 0) || 0;

    // Historical cash collections
    const hColl = await db.installment_payments
      .filter(p => p.payment_date < beforeDate && (!isEmp || p.received_by === entityId) && (!storeId || p.store_id === storeId) && !p.deleted_at)
      .toArray();
    const histCashColl = hColl?.filter(p => {
      const pm = (p.payment_method || '').toLowerCase().trim();
      return pm === 'cash' || pm === 'card' || pm === 'transfer';
    }).reduce((sum, p) => sum + (p.amount || 0), 0) || 0;

    // Historical expenses
    const hExp = await db.expenses
      .filter(e => e.status === 'approved' && e.expense_date < beforeDate && (!isEmp || e.created_by === entityId) && (!storeId || e.store_id === storeId) && !e.deleted_at)
      .toArray();
    const histExpenses = hExp?.reduce((sum, e) => sum + (e.amount || 0), 0) || 0;

    // Historical returns
    const hRet = await db.sales_returns
      .filter(r => r.created_at < beforeDate && (!isEmp || r.created_by === entityId) && (!storeId || r.store_id === storeId) && !r.deleted_at)
      .toArray();
    const histReturns = hRet?.reduce((sum, r) => sum + (r.total_amount || 0), 0) || 0;

    // Historical handovers
    const hHand = await db.cash_handovers
      .filter(h => h.handover_date < beforeDate && (!isEmp || h.employee_id === entityId) && (!storeId || h.store_id === storeId) && !h.deleted_at)
      .toArray();
    const histHandovers = hHand?.reduce((sum, h) => sum + (h.amount || 0), 0) || 0;

    return histCashSales + histInstDownPay + histCashColl - histExpenses - histReturns - histHandovers;
  };

  // ==================== EFFECTS ====================
  useEffect(() => {
    fetchEmployees();
    fetchStores();
  }, []);

  // Auto-select store for non-admin
  useEffect(() => {
    if (!isAdmin && userProfile?.store_id && stores.length > 0) {
      setSelectedStore(userProfile.store_id);
    }
  }, [isAdmin, userProfile?.store_id, stores]);

  useEffect(() => {
    if (employees.length > 0 || stores.length > 0) {
      calculateSessionData();
    }
  }, [selectedDate, selectedEmployee, selectedStore, groupBy, employees, stores]);

  // ==================== TOTALS ====================
  const totals = rows.reduce((acc, d) => ({
    openingBalance: acc.openingBalance + d.opening_balance,
    cashSales: acc.cashSales + d.cash_sales,
    cardSales: acc.cardSales + d.card_sales,
    transferSales: acc.transferSales + d.transfer_sales,
    instDownPay: acc.instDownPay + d.installment_down_payments,
    totalSales: acc.totalSales + d.total_sales,
    cashCollections: acc.cashCollections + d.cash_collections,
    totalCollections: acc.totalCollections + d.total_collections,
    totalExpenses: acc.totalExpenses + d.total_expenses,
    totalReturns: acc.totalReturns + d.total_returns,
    expectedDeposit: acc.expectedDeposit + d.expected_deposit,
    actualDeposit: acc.actualDeposit + d.actual_deposit,
    closingBalance: acc.closingBalance + d.closing_balance,
  }), {
    openingBalance: 0, cashSales: 0, cardSales: 0, transferSales: 0, instDownPay: 0,
    totalSales: 0, cashCollections: 0, totalCollections: 0, totalExpenses: 0,
    totalReturns: 0, expectedDeposit: 0, actualDeposit: 0, closingBalance: 0,
  });

  const depositDiff = totals.actualDeposit - totals.expectedDeposit;

  // ==================== STATUS BADGE ====================
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'reconciled':
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-700 flex items-center gap-1">
          <CheckCircle className="w-3 h-3" /> Balanced
        </span>;
      case 'surplus':
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-amber-100 text-amber-700 flex items-center gap-1">
          <TrendingUp className="w-3 h-3" /> Surplus
        </span>;
      case 'deficit':
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" /> Deficit
        </span>;
      default:
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700 flex items-center gap-1">
          <Clock className="w-3 h-3" /> Pending
        </span>;
    }
  };

  // ==================== LOADING ====================
  if (loading && rows.length === 0) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <Loader2 className="w-12 h-12 animate-spin text-indigo-600 mx-auto" />
            <p className="mt-4 text-gray-500 font-medium">Calculating daily sessions...</p>
          </div>
        </div>
      </div>
    );
  }

  // ==================== RENDER ====================
  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <Users className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Daily Session Report</h1>
            <p className="text-sm text-gray-500">Session-based reconciliation with opening/closing balances, returns & per-store tracking</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Date Picker */}
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-500" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          {/* Admin Only Filters */}
          {isAdmin && (
            <>
              {/* Group By Toggle */}
              <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => setGroupBy('employee')}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${groupBy === 'employee' ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
                >
                  <Users className="w-3.5 h-3.5 inline mr-1" /> By Employee
                </button>
                <button
                  onClick={() => setGroupBy('store')}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${groupBy === 'store' ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
                >
                  <Building2 className="w-3.5 h-3.5 inline mr-1" /> By Store
                </button>
              </div>

              {/* Employee Filter (only when grouping by employee) */}
              {groupBy === 'employee' && (
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-gray-500" />
                  <select
                    value={selectedEmployee}
                    onChange={(e) => setSelectedEmployee(e.target.value)}
                    className="px-3 py-2 border border-gray-200 rounded-lg text-sm min-w-[160px]"
                  >
                    <option value="">All Employees</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>{emp.full_name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Store Filter (admin only) */}
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-gray-500" />
                <select
                  value={selectedStore}
                  onChange={(e) => setSelectedStore(e.target.value)}
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm min-w-[160px]"
                >
                  <option value="">All Stores</option>
                  {stores.map(store => (
                    <option key={store.id} value={store.id}>{store.name_en}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* Non-admin user info */}
          {isEmployee && userProfile && (
            <div className="flex items-center gap-2 px-3 py-2 bg-indigo-50 border border-indigo-100 rounded-lg text-sm text-indigo-700 font-medium">
              <Users className="w-4 h-4" />
              Showing your daily session data
            </div>
          )}

          {/* Refresh Button */}
          <button
            onClick={calculateSessionData}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="glass rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-500">Opening Balance</p>
            <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <p className="text-lg font-bold text-gray-900">{formatCurrency(totals.openingBalance)}</p>
          <p className="text-[10px] text-gray-400">Carried forward</p>
        </div>

        <div className="glass rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-500">Cash Sales</p>
            <Banknote className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <p className="text-lg font-bold text-emerald-700">{formatCurrency(totals.cashSales)}</p>
          <p className="text-[10px] text-gray-400">+ Down payments: {formatCurrency(totals.instDownPay)}</p>
        </div>

        <div className="glass rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-500">Collections</p>
            <Wallet className="w-3.5 h-3.5 text-purple-600" />
          </div>
          <p className="text-lg font-bold text-purple-700">{formatCurrency(totals.totalCollections)}</p>
          <p className="text-[10px] text-gray-400">Cash: {formatCurrency(totals.cashCollections)}</p>
        </div>

        <div className="glass rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-500">Expenses</p>
            <TrendingDown className="w-3.5 h-3.5 text-red-600" />
          </div>
          <p className="text-lg font-bold text-red-700">{formatCurrency(totals.totalExpenses)}</p>
        </div>

        <div className="glass rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-500">Returns</p>
            <RotateCcw className="w-3.5 h-3.5 text-orange-600" />
          </div>
          <p className="text-lg font-bold text-orange-700">{formatCurrency(totals.totalReturns)}</p>
        </div>

        <div className="glass rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-500">Card/Transfer Sales</p>
            <CreditCard className="w-3.5 h-3.5 text-blue-600" />
          </div>
          <p className="text-lg font-bold text-blue-700">{formatCurrency(totals.cardSales + totals.transferSales)}</p>
        </div>
      </div>

      {/* Session Balance Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-5">
          <p className="text-sm text-indigo-700 font-medium">Expected Cash in Hand</p>
          <p className="text-2xl font-bold text-indigo-900 mt-1">{formatCurrency(totals.openingBalance + totals.expectedDeposit)}</p>
          <p className="text-xs text-indigo-500 mt-1">Opening + Today's Net Cash</p>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5">
          <p className="text-sm text-emerald-700 font-medium">Today's Expected Deposit</p>
          <p className="text-2xl font-bold text-emerald-900 mt-1">{formatCurrency(totals.expectedDeposit)}</p>
          <p className="text-xs text-emerald-500 mt-1">Cash Sales + Collections - Expenses - Returns</p>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-xl p-5">
          <p className="text-sm text-blue-700 font-medium">Actual Handover</p>
          <p className="text-2xl font-bold text-blue-900 mt-1">{formatCurrency(totals.actualDeposit)}</p>
          <p className="text-xs text-blue-500 mt-1">Cash handed over today</p>
        </div>

        <div className={`rounded-xl p-5 ${totals.closingBalance <= 1 && totals.closingBalance >= -1 ? 'bg-green-50 border border-green-200' : totals.closingBalance > 0 ? 'bg-amber-50 border border-amber-200' : 'bg-red-50 border border-red-200'}`}>
          <p className={`text-sm font-medium ${totals.closingBalance <= 1 && totals.closingBalance >= -1 ? 'text-green-700' : totals.closingBalance > 0 ? 'text-amber-700' : 'text-red-700'}`}>
            Closing Balance
          </p>
          <p className={`text-2xl font-bold mt-1 ${totals.closingBalance <= 1 && totals.closingBalance >= -1 ? 'text-green-900' : totals.closingBalance > 0 ? 'text-amber-900' : 'text-red-900'}`}>
            {formatCurrency(totals.closingBalance)}
          </p>
          <p className={`text-xs mt-1 ${totals.closingBalance <= 1 && totals.closingBalance >= -1 ? 'text-green-500' : totals.closingBalance > 0 ? 'text-amber-500' : 'text-red-500'}`}>
            {totals.closingBalance <= 1 && totals.closingBalance >= -1 ? 'Fully settled — carries NAD 0.00 tomorrow' : totals.closingBalance > 0 ? 'Undeposited — carries forward to next session' : 'Deficit — more was handed over than expected'}
          </p>
        </div>
      </div>

      {/* Detailed Table */}
      <div className="glass rounded-xl overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-gray-900">
              {groupBy === 'employee' ? 'Employee' : 'Store'} Breakdown
            </h2>
            <p className="text-sm text-gray-500">Detailed session report with opening/closing balances</p>
          </div>
          <span className="text-xs text-gray-400 bg-gray-50 px-2 py-1 rounded">{rows.length} {rows.length === 1 ? 'row' : 'rows'}</span>
        </div>

        {rows.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-gray-900">No Session Data</h3>
            <p className="text-gray-500">No transactions for the selected date and filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-gray-600">{groupBy === 'employee' ? 'Employee' : 'Store'}</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Opening</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Cash Sales</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Collections</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Expenses</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Returns</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Expected</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Handover</th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-600">Closing</th>
                  <th className="px-3 py-3 text-center text-xs font-semibold text-gray-600">Status</th>
                  <th className="px-3 py-3 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((data) => (
                  <React.Fragment key={data.entity_id}>
                    <tr className="hover:bg-gray-50 cursor-pointer" onClick={() => setExpandedRow(expandedRow === data.entity_id ? null : data.entity_id)}>
                      <td className="px-3 py-3">
                        <p className="font-medium text-gray-900">{data.entity_name}</p>
                        <p className="text-xs text-gray-400">{data.sales_count} sales, {data.collections_count} coll.</p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-600">{formatCurrency(data.opening_balance)}</td>
                      <td className="px-3 py-3 text-right font-mono text-emerald-600">{formatCurrency(data.cash_sales)}</td>
                      <td className="px-3 py-3 text-right font-mono text-purple-600">{formatCurrency(data.total_collections)}</td>
                      <td className="px-3 py-3 text-right font-mono text-red-600">{formatCurrency(data.total_expenses)}</td>
                      <td className="px-3 py-3 text-right font-mono text-orange-600">{formatCurrency(data.total_returns)}</td>
                      <td className="px-3 py-3 text-right font-mono font-semibold">{formatCurrency(data.expected_deposit)}</td>
                      <td className="px-3 py-3 text-right font-mono text-blue-600">{formatCurrency(data.actual_deposit)}</td>
                      <td className={`px-3 py-3 text-right font-mono font-bold ${data.closing_balance > 1 ? 'text-amber-600' : data.closing_balance < -1 ? 'text-red-600' : 'text-green-600'}`}>
                        {formatCurrency(data.closing_balance)}
                      </td>
                      <td className="px-3 py-3 text-center">{getStatusBadge(data.status)}</td>
                      <td className="px-3 py-3">
                        {expandedRow === data.entity_id ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                      </td>
                    </tr>
                    {/* Expanded Detail Row */}
                    {expandedRow === data.entity_id && (
                      <tr key={`${data.entity_id}-detail`}>
                        <td colSpan={11} className="px-6 py-4 bg-slate-50">
                          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 text-xs">
                            <div>
                              <p className="text-gray-500 mb-1">Card Sales</p>
                              <p className="font-bold text-blue-700">{formatCurrency(data.card_sales)}</p>
                            </div>
                            <div>
                              <p className="text-gray-500 mb-1">Transfer Sales</p>
                              <p className="font-bold text-cyan-700">{formatCurrency(data.transfer_sales)}</p>
                            </div>
                            <div>
                              <p className="text-gray-500 mb-1">Installment Down Pay</p>
                              <p className="font-bold text-violet-700">{formatCurrency(data.installment_down_payments)}</p>
                            </div>
                            <div>
                              <p className="text-gray-500 mb-1">Cash Collections</p>
                              <p className="font-bold text-purple-700">{formatCurrency(data.cash_collections)}</p>
                            </div>
                            <div>
                              <p className="text-gray-500 mb-1">Card Collections</p>
                              <p className="font-bold text-blue-600">{formatCurrency(data.card_collections)}</p>
                            </div>
                            <div>
                              <p className="text-gray-500 mb-1">Transfer Collections</p>
                              <p className="font-bold text-cyan-600">{formatCurrency(data.transfer_collections)}</p>
                            </div>
                          </div>
                          <div className="mt-3 pt-3 border-t border-gray-200 text-xs text-gray-500">
                            <span className="font-medium text-gray-700">Session Formula:</span>{' '}
                            Opening ({formatCurrency(data.opening_balance)}) + Cash Sales ({formatCurrency(data.cash_sales)})
                            + Collections ({formatCurrency(data.cash_collections)})
                            + Down Payments ({formatCurrency(data.installment_down_payments)})
                            − Expenses ({formatCurrency(data.total_expenses)})
                            − Returns ({formatCurrency(data.total_returns)})
                            − Handover ({formatCurrency(data.actual_deposit)})
                            = Closing ({formatCurrency(data.closing_balance)})
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
              <tfoot className="bg-gray-100 font-semibold text-sm">
                <tr>
                  <td className="px-3 py-3">TOTAL</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(totals.openingBalance)}</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(totals.cashSales)}</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(totals.totalCollections)}</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(totals.totalExpenses)}</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(totals.totalReturns)}</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(totals.expectedDeposit)}</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(totals.actualDeposit)}</td>
                  <td className={`px-3 py-3 text-right ${totals.closingBalance > 1 ? 'text-amber-700' : totals.closingBalance < -1 ? 'text-red-700' : 'text-green-700'}`}>
                    {formatCurrency(totals.closingBalance)}
                  </td>
                  <td></td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Session Info */}
      <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 text-sm text-indigo-800">
        <p className="font-semibold mb-1">How Sessions Work</p>
        <ul className="list-disc list-inside space-y-1 text-xs text-indigo-600">
          <li><strong>Opening Balance</strong> = All historical cash in minus cash out minus previous handovers (auto-carried forward)</li>
          <li><strong>Expected Deposit</strong> = Today&apos;s Cash Sales + Cash Collections + Installment Down Payments − Expenses − Returns</li>
          <li><strong>Closing Balance</strong> = Opening + Expected − Actual Handover. This becomes tomorrow&apos;s Opening Balance.</li>
          <li><strong>Returns</strong> are deducted from Expected Deposit as cash refunds reduce the drawer total</li>
        </ul>
      </div>
    </div>
  );
}
