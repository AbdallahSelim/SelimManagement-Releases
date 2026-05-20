import { useState, useEffect, useCallback } from 'react';
import { M, ChevronLeft, ChevronRight } from '../components/shared/TableIcons';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import {
  DollarSign, TrendingUp, TrendingDown, Calendar, Building2,
  RefreshCw, Download, Eye, Wallet, CreditCard, Banknote,
  ArrowRight, Package, AlertTriangle, CheckCircle, XCircle, Printer
} from 'lucide-react';

interface FinancialData {
  total_cash_sales: number;
  total_transfer_sales: number;
  total_card_sales: number;
  total_installdown_payments: number;
  total_collections: number;
  total_expenses: number;
  total_returns: number;
  total_handed_over: number;
  expected_cash: number;
  actual_cash: number;
  missing_amount: number;
  more_amount: number;
  opening_balance: number;
  closing_balance: number;
  drawer_total: number;
  bank_total: number;
  drawer_collections: number;
  bank_collections: number;
  inst_down_drawer: number;
  inst_down_bank: number;
}

interface DailyTransaction {
  id: string;
  type: string;
  reference: string;
  date: string;
  amount: number;
  payment_method: string;
  description?: string;
}

interface Store {
  id: string;
  name_en: string;
}

interface Employee {
  id: string;
  user_id?: string;
  full_name?: string;
  email?: string;
  name?: string;
}

interface UserMoneySummary {
  user_id: string;
  user_name: string;
  drawer_collected: number;
  bank_collected: number;
  expenses: number;
  returns: number;
  expected_cash: number;
  handed_over: number;
  remaining_cash: number;
}

interface PaymentMethodOption {
  id: string;
  name: string;
  type: string;
}

export default function MoneyTracker() {
  const { userProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  
// Filters
const [dateFrom, setDateFrom] = useState(new Date().toISOString().split('T')[0]);
const [dateTo, setDateTo] = useState(new Date().toISOString().split('T')[0]);
const [selectedStore, setSelectedStore] = useState<string>('');
const [selectedUser, setSelectedUser] = useState<string>('');
const [datePreset, setDatePreset] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today');
  
  // Data
  const [financialData, setFinancialData] = useState<FinancialData | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [transactions, setTransactions] = useState<DailyTransaction[]>([]);
  const [userSummaries, setUserSummaries] = useState<UserMoneySummary[]>([]);
  const [activeTab, setActiveTab] = useState<'summary' | 'transactions' | 'cash' | 'bank'>('summary');
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);
  
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  // Fetch payment methods from database to determine cash_like vs bank
  const fetchPaymentMethods = async () => {
    try {
      const data = await db.payment_methods.filter(pm => pm.is_active === true).toArray();
      setPaymentMethods(data || []);
    } catch (err) {
      console.warn('Could not fetch payment methods:', err);
      setPaymentMethods([]);
    }
  };

  // Check if payment method is cash-like (goes to drawer) - matches Sales.tsx logic
  const isDrawerPayment = (method: string | null | undefined): boolean => {
    if (!method || typeof method !== 'string') return false; // NULL/empty defaults to bank (matches Sales.tsx)
    const pmName = method.toLowerCase().trim();
    
    // Check the database payment_methods table first
    const pm = paymentMethods.find(p => 
      p.name && (p.name.toLowerCase().trim() === pmName)
    );
    if (pm) {
      return pm.type === 'cash_like';
    }
    
    // Fallback: cash-like methods - matches Sales.tsx
    const cashLikeMethods = ['cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex'];
    return cashLikeMethods.includes(pmName);
  };

  // Check if payment method is bank (transfer to bank account) - matches Sales.tsx logic
  const isBankPayment = (method: string | null | undefined): boolean => {
    if (!method || typeof method !== 'string') return true; // NULL/empty defaults to bank (matches Sales.tsx)
    const pmName = method.toLowerCase().trim();
    
    // Check the database payment_methods table first
    const pm = paymentMethods.find(p => 
      p.name && (p.name.toLowerCase().trim() === pmName)
    );
    if (pm) {
      return pm.type === 'bank';
    }
    
    // Fallback: bank transfer variations - matches Sales.tsx
    const bankMethods = ['transfer', 'bank transfer', 'bank', 'fnb', 'standard bank', 'wire', 'pay2cell', 'pay to cell', 'ewallet', 'mobile money', 'mom'];
    return bankMethods.includes(pmName);
  };

  // Fetch stores
  const fetchStores = async () => {
    try {
      let data = await db.stores.filter(s => s.is_active === true).toArray();
      if (!isAdmin && userProfile?.store_id) {
        data = data.filter(s => s.id === userProfile.store_id);
      }
      if (!data) {
        console.warn('Could not fetch stores: no data');
        setStores([]);
      } else {
        setStores(data || []);
        if (data?.length === 1) {
          setSelectedStore(data[0].id);
        }
      }
    } catch (err) {
      console.warn('Error fetching stores:', err);
      setStores([]);
    }
  };

// Fetch employees for admin user filtering
const fetchEmployees = async () => {
if (!isAdmin) {
setEmployees([]);
return;
}
try {
const data = await db.user_roles
.filter((p: any) => p.is_active !== false && !p.deleted_at)
.toArray();
setEmployees(data.map((p: any) => ({ id: p.id, user_id: p.user_id, full_name: p.full_name || p.name, name: p.name, email: p.email })) || []);
} catch (err) {
console.warn('Error fetching employees:', err);
setEmployees([]);
}
};

  // Calculate financial data using local Dexie
  const calculateFinancialData = useCallback(async () => {
    setLoading(true);
    setProcessing(true);

    try {
      const allActiveStores = stores.length > 0 ? stores : await db.stores.filter((s: any) => s.is_active === true && !s.deleted_at).toArray();
      const storeIds = selectedStore
        ? [selectedStore]
        : isAdmin
          ? allActiveStores.map((store: any) => store.id)
          : userProfile?.store_id ? [userProfile.store_id] : [];

      if (storeIds.length === 0) {
        setFinancialData(null);
        setTransactions([]);
        setUserSummaries([]);
        return;
      }

      const selectedEmployee = employees.find(emp => emp.id === selectedUser || emp.user_id === selectedUser);
      const effectiveUserId = selectedUser || (!isAdmin ? userProfile?.id || '' : '');
      const effectiveAuthUserId = selectedEmployee?.user_id || (!isAdmin ? userProfile?.user_id || '' : '');
      const matchesUser = (row: any, fields: string[]) => {
        if (!effectiveUserId && !effectiveAuthUserId) return true;
        return fields.some(field => row[field] === effectiveUserId || row[field] === effectiveAuthUserId);
      };

      const dateStart = dateFrom + 'T00:00:00';
      const nextDay = new Date(dateTo);
      nextDay.setDate(nextDay.getDate() + 1);
      const dateEnd = nextDay.toISOString();
      
      // Get opening balance from last handover before dateFrom
      const allHandovers = await db.cash_handovers
        .filter((h: any) => storeIds.includes(h.store_id) && !h.deleted_at && matchesUser(h, ['employee_id', 'created_by']))
        .toArray();
      const priorHandovers = allHandovers
        .filter((h: any) => h.handover_date < dateFrom)
        .sort((a: any, b: any) => new Date(b.created_at || b.handover_date).getTime() - new Date(a.created_at || a.handover_date).getTime());
      const openingBalance = selectedStore && priorHandovers.length > 0
        ? (priorHandovers[0].remaining_balance || 0)
        : 0;

      // Get payment method classifications
      const paymentMethods = await db.payment_methods
        .filter((pm: any) => !pm.deleted_at)
        .toArray();
      // Payment method checker helpers
      const isDrawerLocal = (method: string | null | undefined): boolean => {
        if (!method || typeof method !== 'string') return false;
        const pmName = method.toLowerCase().trim();
        const pm = paymentMethods.find((p: any) => p.id === method || (p.name && p.name.toLowerCase().trim() === pmName));
        if (pm) return pm.type === 'cash_like';
        const cashLikeMethods = ['cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex'];
        return cashLikeMethods.includes(pmName);
      };

      const isBankLocal = (method: string | null | undefined): boolean => {
        if (!method || typeof method !== 'string') return true;
        const pmName = method.toLowerCase().trim();
        const pm = paymentMethods.find((p: any) => p.id === method || (p.name && p.name.toLowerCase().trim() === pmName));
        if (pm) return pm.type === 'bank';
        const bankMethods = ['transfer', 'bank transfer', 'bank', 'fnb', 'standard bank', 'wire', 'pay2cell', 'pay to cell', 'ewallet', 'mobile money', 'mom'];
        return bankMethods.includes(pmName);
      };

      // Get sales in period
      const periodSales = await db.sales
        .filter((s: any) => {
          if (s.deleted_at) return false;
          if (!storeIds.includes(s.store_id)) return false;
          if (!matchesUser(s, ['created_by', 'employee_id'])) return false;
          if (s.status !== 'completed') return false;
          if (s.created_at < dateStart || s.created_at >= dateEnd) return false;
          return true;
        })
        .toArray();
      const totalCashSales = periodSales
        .filter((s: any) => isDrawerLocal(s.payment_method))
        .reduce((sum: number, s: any) => sum + (s.total_amount || 0), 0);
      const totalTransferSales = periodSales
        .filter((s: any) => isBankLocal(s.payment_method))
        .reduce((sum: number, s: any) => sum + (s.total_amount || 0), 0);
      const totalInstalldown = periodSales
        .filter((s: any) => s.sale_type === 'installment')
        .reduce((sum: number, s: any) => sum + (s.down_payment || 0), 0);
      const instDownDrawer = periodSales
        .filter((s: any) => s.sale_type === 'installment' && isDrawerLocal(s.payment_method))
        .reduce((sum: number, s: any) => sum + (s.down_payment || 0), 0);
      const instDownBank = periodSales
        .filter((s: any) => s.sale_type === 'installment' && isBankLocal(s.payment_method))
        .reduce((sum: number, s: any) => sum + (s.down_payment || 0), 0);

      // Get expenses in period
      const periodExpenses = await db.expenses
        .filter((e: any) => {
          if (e.deleted_at) return false;
          if (!storeIds.includes(e.store_id)) return false;
          if (!matchesUser(e, ['created_by', 'employee_id'])) return false;
          if (e.status !== 'approved') return false;
          if (e.expense_date < dateFrom || e.expense_date > dateTo) return false;
          return true;
        })
        .toArray();
      const totalExpenses = periodExpenses.reduce((sum: number, e: any) => sum + (e.amount || 0), 0);

      // Get returns in period
      const periodReturns = await db.sales_returns
        .filter((r: any) => {
          if (r.deleted_at) return false;
          if (!storeIds.includes(r.store_id)) return false;
          if (!matchesUser(r, ['created_by', 'employee_id'])) return false;
          if (r.created_at < dateStart || r.created_at >= dateEnd) return false;
          return true;
        })
        .toArray();
      const totalReturns = periodReturns.reduce((sum: number, r: any) => sum + (r.total_amount || 0), 0);

      // Get installment collections in period
      const periodCollections = await db.installment_payments
        .filter((c: any) => {
          if (c.deleted_at) return false;
          if (!storeIds.includes(c.store_id)) return false;
          if (!matchesUser(c, ['received_by', 'created_by', 'collected_by'])) return false;
          if (c.payment_date < dateFrom || c.payment_date > dateTo) return false;
          return true;
        })
        .toArray();
      const totalCollections = periodCollections.reduce((sum: number, c: any) => sum + (c.amount || 0), 0);
      const drawerCollections = periodCollections
        .filter((c: any) => isDrawerLocal(c.payment_method))
        .reduce((sum: number, c: any) => sum + (c.amount || 0), 0);
      const bankCollections = periodCollections
        .filter((c: any) => isBankLocal(c.payment_method))
        .reduce((sum: number, c: any) => sum + (c.amount || 0), 0);

      // Get handovers in period
      const periodHandovers = await db.cash_handovers
        .filter((h: any) => {
          if (h.deleted_at) return false;
          if (!storeIds.includes(h.store_id)) return false;
          if (!matchesUser(h, ['employee_id', 'created_by'])) return false;
          if (h.handover_date < dateFrom || h.handover_date > dateTo) return false;
          return true;
        })
        .toArray();
      const totalHandedOver = periodHandovers.reduce((sum: number, h: any) => sum + (h.amount || 0), 0);

      const drawerTotal = totalCashSales + drawerCollections + instDownDrawer;
      const bankTotal = totalTransferSales + bankCollections + instDownBank;
      const expectedCash = openingBalance + drawerTotal - totalExpenses - totalReturns;
      const actualCash = expectedCash - totalHandedOver;
      const missing = totalHandedOver > 0 ? Math.max(0, expectedCash - totalHandedOver) : 0;
      const more = Math.max(0, totalHandedOver - expectedCash);

      const userNameById = new Map<string, string>();
      employees.forEach(emp => {
        const label = emp.full_name || emp.name || emp.email || emp.id;
        userNameById.set(emp.id, label);
        if (emp.user_id) userNameById.set(emp.user_id, label);
      });
      if (userProfile) {
        userNameById.set(userProfile.id, userProfile.full_name || userProfile.name || 'Current User');
        userNameById.set(userProfile.user_id, userProfile.full_name || userProfile.name || 'Current User');
      }

      const summaryMap = new Map<string, UserMoneySummary>();
      const ensureSummary = (id: string | null | undefined) => {
        const key = id || 'unknown';
        if (!summaryMap.has(key)) {
          summaryMap.set(key, {
            user_id: key,
            user_name: userNameById.get(key) || (key === 'unknown' ? 'Unknown' : key),
            drawer_collected: 0,
            bank_collected: 0,
            expenses: 0,
            returns: 0,
            expected_cash: 0,
            handed_over: 0,
            remaining_cash: 0,
          });
        }
        return summaryMap.get(key)!;
      };

      periodSales.forEach((sale: any) => {
        const summary = ensureSummary(sale.created_by || sale.employee_id);
        const amount = sale.sale_type === 'installment' ? (sale.down_payment || 0) : (sale.total_amount || 0);
        if (isDrawerLocal(sale.payment_method)) summary.drawer_collected += amount;
        if (isBankLocal(sale.payment_method)) summary.bank_collected += amount;
      });
      periodCollections.forEach((collection: any) => {
        const summary = ensureSummary(collection.received_by || collection.created_by || collection.collected_by);
        if (isDrawerLocal(collection.payment_method)) summary.drawer_collected += collection.amount || 0;
        if (isBankLocal(collection.payment_method)) summary.bank_collected += collection.amount || 0;
      });
      periodExpenses.forEach((expense: any) => {
        ensureSummary(expense.created_by || expense.employee_id).expenses += expense.amount || 0;
      });
      periodReturns.forEach((saleReturn: any) => {
        ensureSummary(saleReturn.created_by || saleReturn.employee_id).returns += saleReturn.total_amount || 0;
      });
      periodHandovers.forEach((handover: any) => {
        ensureSummary(handover.employee_id || handover.created_by).handed_over += handover.amount || 0;
      });
      const summaries = Array.from(summaryMap.values()).map(summary => ({
        ...summary,
        expected_cash: summary.drawer_collected - summary.expenses - summary.returns,
        remaining_cash: summary.drawer_collected - summary.expenses - summary.returns - summary.handed_over,
      })).sort((a, b) => b.drawer_collected + b.bank_collected - (a.drawer_collected + a.bank_collected));
      setUserSummaries(summaries);

      setFinancialData({
        total_cash_sales: totalCashSales,
        total_transfer_sales: totalTransferSales,
        total_card_sales: 0,
        total_installdown_payments: totalInstalldown,
        total_collections: totalCollections,
        total_expenses: totalExpenses,
        total_returns: totalReturns,
        total_handed_over: totalHandedOver,
        expected_cash: expectedCash,
        actual_cash: actualCash,
        missing_amount: missing,
        more_amount: more,
        opening_balance: openingBalance,
        closing_balance: actualCash,
        drawer_total: drawerTotal,
        bank_total: bankTotal,
        drawer_collections: drawerCollections,
        bank_collections: bankCollections,
        inst_down_drawer: instDownDrawer,
        inst_down_bank: instDownBank
      });

    } catch (err) {
      console.error('Error calculating financial data:', err);
    } finally {
      setLoading(false);
      setProcessing(false);
    }
  }, [selectedStore, selectedUser, dateFrom, dateTo, isAdmin, userProfile, stores, employees]);

  // Fetch transactions for the period
  const fetchTransactions = async () => {
    try {
      const allActiveStores = stores.length > 0 ? stores : await db.stores.filter((s: any) => s.is_active === true && !s.deleted_at).toArray();
      const storeIds = selectedStore
        ? [selectedStore]
        : isAdmin
          ? allActiveStores.map((store: any) => store.id)
          : userProfile?.store_id ? [userProfile.store_id] : [];

      if (storeIds.length === 0) {
        setTransactions([]);
        return;
      }

      const selectedEmployee = employees.find(emp => emp.id === selectedUser || emp.user_id === selectedUser);
      const effectiveUserId = selectedUser || (!isAdmin ? userProfile?.id || '' : '');
      const effectiveAuthUserId = selectedEmployee?.user_id || (!isAdmin ? userProfile?.user_id || '' : '');
      const matchesUser = (row: any, fields: string[]) => {
        if (!effectiveUserId && !effectiveAuthUserId) return true;
        return fields.some(field => row[field] === effectiveUserId || row[field] === effectiveAuthUserId);
      };

      const dateStart = dateFrom + 'T00:00:00';
      const nextDay = new Date(dateTo);
      nextDay.setDate(nextDay.getDate() + 1);
      const dateEnd = nextDay.toISOString();
      const allTransactions: DailyTransaction[] = [];

      // Sales - get all for the store (all employees)
      let salesData: any[] = [];
      try {
        salesData = await db.sales
          .filter(s => storeIds.includes(s.store_id) && matchesUser(s, ['created_by', 'employee_id']) && s.status === 'completed' && s.created_at >= dateStart && s.created_at < dateEnd)
          .toArray();
      } catch (e) { console.warn('Could not fetch sales', e); }
      
      salesData.forEach(s => {
        const type = s.sale_type === 'installment' ? 'Installment Down' : 'Sale';
        allTransactions.push({
          id: s.id,
          type: type,
          reference: s.invoice_number,
          date: s.created_at,
          amount: s.sale_type === 'installment' ? s.down_payment || 0 : s.total_amount,
          payment_method: s.payment_method || 'cash',
          description: s.sale_type === 'installment' ? `Down Payment: NAD ${s.down_payment || 0}` : ''
        });
      });

      // Expenses - get all for the store
      let expData: any[] = [];
      try {
        expData = await db.expenses
          .filter(e => storeIds.includes(e.store_id) && matchesUser(e, ['created_by', 'employee_id']) && e.expense_date >= dateFrom && e.expense_date <= dateTo && e.status === 'approved')
          .toArray();
      } catch (e) { console.warn('Could not fetch expenses', e); }
      
      expData.forEach(e => {
        allTransactions.push({
          id: e.id,
          type: 'Expense',
          reference: e.description?.slice(0, 30) || 'Expense',
          date: e.expense_date,
          amount: e.amount,
          payment_method: e.payment_method || 'cash',
          description: e.description
        });
      });

      // Returns - get all for the store
      let retData: any[] = [];
      try {
        retData = await db.sales_returns
          .filter(r => storeIds.includes(r.store_id) && matchesUser(r, ['created_by', 'employee_id']) && r.created_at >= dateStart && r.created_at < dateEnd)
          .toArray();
      } catch (e) { console.warn('Could not fetch returns', e); }
      
      retData.forEach(r => {
        allTransactions.push({
          id: r.id,
          type: 'Return',
          reference: `Return-${r.id.slice(0, 8)}`,
          date: r.created_at,
          amount: r.total_amount,
          payment_method: 'cash',
          description: 'Sales Return'
        });
      });

      // Handovers - get all for the store
      let handData: any[] = [];
      try {
        handData = await db.cash_handovers
          .filter(h => storeIds.includes(h.store_id) && matchesUser(h, ['employee_id', 'created_by']) && h.handover_date >= dateFrom && h.handover_date <= dateTo)
          .toArray();
      } catch (e) { console.warn('Could not fetch handovers', e); }

      handData.forEach(h => {
        allTransactions.push({
          id: h.id,
          type: 'Handover',
          reference: `Handover #${h.id.slice(0, 8)}`,
          date: h.handover_date,
          amount: h.amount || 0,
          payment_method: 'cash',
          description: h.notes || 'Cash handover'
        });
      });

      // Collections - get all for the date range (all employees)
      let collData: any[] = [];
      try {
        collData = await db.installment_payments
          .filter(c => storeIds.includes(c.store_id) && matchesUser(c, ['received_by', 'created_by', 'collected_by']) && c.payment_date >= dateFrom && c.payment_date <= dateTo)
          .toArray();
      } catch (e) { console.warn('Could not fetch collections', e); }
      
      collData.forEach(c => {
        allTransactions.push({
          id: c.id,
          type: 'Collection',
          reference: `Collection #${c.id.slice(0, 8)}`,
          date: c.payment_date,
          amount: c.amount,
          payment_method: c.payment_method || 'cash',
          description: 'Installment Payment'
        });
      });

      // Sort by date descending
      allTransactions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setTransactions(allTransactions);

    } catch (err) {
      console.error('Error fetching transactions:', err);
    }
  };

  // Load initial data
  useEffect(() => {
    fetchStores();
    fetchEmployees();
    fetchPaymentMethods();
  }, []);

  // Recalculate when filters change
  useEffect(() => {
    calculateFinancialData();
    fetchTransactions();
  }, [selectedStore, selectedUser, dateFrom, dateTo, stores.length, employees.length, userProfile?.id, userProfile?.store_id]);

  // Handle date preset
  useEffect(() => {
    const today = new Date();
    let fromDate = new Date();
    let toDate = new Date();
    
    switch (datePreset) {
      case 'today':
        fromDate = today;
        toDate = today;
        break;
      case 'yesterday':
        fromDate.setDate(fromDate.getDate() - 1);
        toDate.setDate(toDate.getDate() - 1);
        break;
      case 'week':
        fromDate.setDate(fromDate.getDate() - 7);
        break;
      case 'month':
        fromDate.setDate(fromDate.getDate() - 30);
        break;
      case 'custom':
        return;
    }
    
    setDateFrom(fromDate.toISOString().split('T')[0]);
    setDateTo(toDate.toISOString().split('T')[0]);
  }, [datePreset]);

  // Format currency
  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  // Format date
  const formatDate = (date: string) => new Date(date).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric'
  });

  // Calculate totals
  const totalCollected = financialData ? 
    financialData.drawer_total + financialData.bank_total : 0;

  const netPosition = financialData ?
    financialData.drawer_total + financialData.bank_total - 
    financialData.total_expenses - financialData.total_returns : 0;

  const drawerTransactions = transactions.filter(t => 
    isDrawerPayment(t.payment_method) || 
    t.type === 'Expense' || 
    t.type === 'Return' || 
    t.type === 'Handover'
  );

  const bankTransactions = transactions.filter(t => 
    isBankPayment(t.payment_method) && 
    t.type !== 'Expense' && 
    t.type !== 'Return' && 
    t.type !== 'Handover'
  );

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <Wallet className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Money Tracker</h1>
            <p className="text-sm text-gray-500">Track all money collected, expenses, and handovers</p>
          </div>
        </div>
        <button
          onClick={() => { calculateFinancialData(); fetchTransactions(); }}
          disabled={processing}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${processing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Date Preset */}
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-400" />
            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as any)}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">Last 7 Days</option>
              <option value="month">Last 30 Days</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {/* Date From */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setDatePreset('custom'); }}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          {/* Date To */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setDatePreset('custom'); }}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

{/* Store Filter */}
<div className="flex items-center gap-2">
<Building2 className="w-4 h-4 text-gray-400" />
<select
value={selectedStore}
onChange={(e) => setSelectedStore(e.target.value)}
className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
>
<option value="">{isAdmin ? 'All Stores' : 'Your Store'}</option>
{stores.map(store => (
<option key={store.id} value={store.id}>{store.name_en}</option>
))}
</select>
</div>

{/* User Filter - Admin only */}
{isAdmin && (
<div className="flex items-center gap-2">
<select
value={selectedUser}
onChange={(e) => setSelectedUser(e.target.value)}
className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
>
<option value="">All Users</option>
{employees.map(emp => (
<option key={emp.id} value={emp.id}>
{emp.full_name || emp.email || emp.id}
</option>
))}
</select>
</div>
)}

{/* Current user indicator for non-admin */}
{!isAdmin && (
<div className="flex items-center gap-2">
<span className="text-sm text-gray-500">User:</span>
<span className="px-3 py-2 bg-primary-50 text-primary-700 rounded-lg text-sm font-medium">
{userProfile?.full_name || userProfile?.name || (userProfile as any)?.email || 'Current User'}
</span>
</div>
)}
</div>
</div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl">
        <div className="flex border-b border-slate-200 overflow-x-auto">
          <button
            onClick={() => setActiveTab('summary')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'summary' ? 'text-primary-600 border-b-2 border-primary-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4" />
              Summary
            </div>
          </button>
          <button
            onClick={() => setActiveTab('transactions')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'transactions' ? 'text-primary-600 border-b-2 border-primary-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4" />
              Transactions
            </div>
          </button>
          <button
            onClick={() => setActiveTab('cash')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'cash' ? 'text-primary-600 border-b-2 border-primary-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Banknote className="w-4 h-4" />
              Cash (Drawer)
            </div>
          </button>
          <button
            onClick={() => setActiveTab('bank')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'bank' ? 'text-primary-600 border-b-2 border-primary-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4" />
              Bank Transfer
            </div>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6">
          {loading ? (
            <div className="p-12 text-center">
              <RefreshCw className="w-8 h-8 animate-spin text-primary-600 mx-auto" />
              <p className="mt-4 text-gray-500">Loading financial data...</p>
            </div>
          ) : !financialData ? (
            <div className="p-12 text-center">
              <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">Select a store to view financial data</p>
            </div>
          ) : (
            <>
              {/* Summary Tab */}
              {activeTab === 'summary' && (
                <div className="space-y-6">
                  {/* Money Collected Cards */}
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-green-600" />
                      Money Collected
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                      <div className="glass rounded-xl p-4 border-l-4 border-green-500">
                        <p className="text-xs text-gray-500 mb-1">Drawer Sales</p>
                        <p className="text-xl font-bold text-green-700">{formatCurrency(financialData.total_cash_sales)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-purple-500">
                        <p className="text-xs text-gray-500 mb-1">Bank Sales</p>
                        <p className="text-xl font-bold text-purple-700">{formatCurrency(financialData.total_transfer_sales)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-amber-500">
                        <p className="text-xs text-gray-500 mb-1">Inst Down (Drawer)</p>
                        <p className="text-xl font-bold text-amber-700">{formatCurrency(financialData.inst_down_drawer)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-cyan-500">
                        <p className="text-xs text-gray-500 mb-1">Collections (Drawer)</p>
                        <p className="text-xl font-bold text-cyan-700">{formatCurrency(financialData.drawer_collections)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-blue-500">
                        <p className="text-xs text-gray-500 mb-1">Drawer Total</p>
                        <p className="text-xl font-bold text-blue-700">{formatCurrency(financialData.drawer_total)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-emerald-500 bg-emerald-50">
                        <p className="text-xs text-gray-600 mb-1 font-semibold">TOTAL COLLECTED</p>
                        <p className="text-2xl font-bold text-emerald-700">{formatCurrency(totalCollected)}</p>
                      </div>
                    </div>
                  </div>

                  {/* User Summary */}
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                      <Wallet className="w-5 h-5 text-indigo-600" />
                      Collected by User
                    </h3>
                    <div className="glass rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead className="bg-slate-50 border-b">
                            <tr>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">User</th>
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Drawer Collected</th>
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Bank Collected</th>
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Expected Cash</th>
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Handed Over</th>
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Remaining</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {userSummaries.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">No user collections for this period</td>
                              </tr>
                            ) : userSummaries.map(summary => (
                              <tr key={summary.user_id} className="hover:bg-slate-50">
                                <td className="px-4 py-3 text-sm font-medium text-gray-900">{summary.user_name}</td>
                                <td className="px-4 py-3 text-sm text-right font-semibold text-green-700">{formatCurrency(summary.drawer_collected)}</td>
                                <td className="px-4 py-3 text-sm text-right font-semibold text-blue-700">{formatCurrency(summary.bank_collected)}</td>
                                <td className="px-4 py-3 text-sm text-right font-semibold text-slate-700">{formatCurrency(summary.expected_cash)}</td>
                                <td className="px-4 py-3 text-sm text-right font-semibold text-purple-700">{formatCurrency(summary.handed_over)}</td>
                                <td className={`px-4 py-3 text-sm text-right font-bold ${summary.remaining_cash > 0 ? 'text-amber-700' : summary.remaining_cash < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                                  {formatCurrency(summary.remaining_cash)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Bank Summary */}
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                      <CreditCard className="w-5 h-5 text-purple-600" />
                      Bank Payments
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="glass rounded-xl p-4 border-l-4 border-purple-500">
                        <p className="text-xs text-gray-500 mb-1">Inst Down (Bank)</p>
                        <p className="text-xl font-bold text-purple-700">{formatCurrency(financialData.inst_down_bank)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-cyan-500">
                        <p className="text-xs text-gray-500 mb-1">Collections (Bank)</p>
                        <p className="text-xl font-bold text-cyan-700">{formatCurrency(financialData.bank_collections)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-blue-500 bg-blue-50">
                        <p className="text-xs text-gray-600 mb-1 font-semibold">BANK TOTAL</p>
                        <p className="text-2xl font-bold text-blue-700">{formatCurrency(financialData.bank_total)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Expenses & Returns */}
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                      <TrendingDown className="w-5 h-5 text-red-600" />
                      Money Out
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="glass rounded-xl p-4 border-l-4 border-red-500">
                        <p className="text-xs text-gray-500 mb-1">Expenses</p>
                        <p className="text-xl font-bold text-red-700">{formatCurrency(financialData.total_expenses)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-orange-500">
                        <p className="text-xs text-gray-500 mb-1">Returns</p>
                        <p className="text-xl font-bold text-orange-700">{formatCurrency(financialData.total_returns)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-rose-500 bg-rose-50">
                        <p className="text-xs text-gray-600 mb-1 font-semibold">TOTAL OUT</p>
                        <p className="text-2xl font-bold text-rose-700">{formatCurrency(financialData.total_expenses + financialData.total_returns)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Handover & Balance */}
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                      <Wallet className="w-5 h-5 text-primary-600" />
                      Cash Position
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="glass rounded-xl p-4">
                        <p className="text-xs text-gray-500 mb-1">Opening Balance</p>
                        <p className="text-xl font-bold text-gray-700">{formatCurrency(financialData.opening_balance)}</p>
                      </div>
                      <div className="glass rounded-xl p-4">
                        <p className="text-xs text-gray-500 mb-1">Expected Cash</p>
                        <p className="text-xl font-bold text-blue-700">{formatCurrency(financialData.expected_cash)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-green-500">
                        <p className="text-xs text-gray-500 mb-1">Handed Over</p>
                        <p className="text-xl font-bold text-green-700">{formatCurrency(financialData.total_handed_over)}</p>
                      </div>
                      <div className="glass rounded-xl p-4 border-l-4 border-emerald-500 bg-emerald-50">
                        <p className="text-xs text-gray-600 mb-1 font-semibold">REMAINING CASH</p>
                        <p className="text-2xl font-bold text-emerald-700">{formatCurrency(financialData.actual_cash)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Missing / More Alert */}
                  {(financialData.missing_amount > 0 || financialData.more_amount > 0) && (
                    <div className="glass rounded-xl p-4 border-l-4 border-amber-500 bg-amber-50">
                      <div className="flex items-center gap-3">
                        <AlertTriangle className="w-6 h-6 text-amber-600" />
                        <div>
                          <p className="font-semibold text-amber-800">
                            {financialData.missing_amount > 0 ? 'SHORTAGE (Missing)' : 'OVERAGE (More)'}
                          </p>
                          <p className="text-2xl font-bold text-amber-700">
                            {formatCurrency(financialData.missing_amount > 0 ? financialData.missing_amount : financialData.more_amount)}
                          </p>
                          {financialData.missing_amount > 0 ? (
                            <p className="text-sm text-amber-600">Handed over is LESS than expected - need to investigate</p>
                          ) : (
                            <p className="text-sm text-amber-600">Handed over is MORE than expected - may need to refund customer</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Net Position */}
                  <div className="glass rounded-xl p-6 bg-gradient-to-r from-primary-50 to-primary-100">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-primary-700 font-medium">NET POSITION</p>
                        <p className="text-3xl font-bold text-primary-800">{formatCurrency(netPosition)}</p>
                      </div>
                      <div className={`p-4 rounded-full ${netPosition >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
                        {netPosition >= 0 ? (
                          <CheckCircle className="w-8 h-8 text-green-600" />
                        ) : (
                          <XCircle className="w-8 h-8 text-red-600" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Transactions Tab */}
              {activeTab === 'transactions' && (
                <div className="space-y-4">
                  <div className="glass rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Type</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Reference</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Method</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {transactions.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                                No transactions found for the selected period
                              </td>
                            </tr>
                          ) : (
                            transactions.map((t, i) => (
                              <tr key={i} className="hover:bg-slate-50">
                                <td className="px-4 py-3">
                                  <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                                    t.type === 'Sale' ? 'bg-green-100 text-green-700' :
                                    t.type === 'Collection' ? 'bg-cyan-100 text-cyan-700' :
                                    t.type === 'Expense' ? 'bg-red-100 text-red-700' :
                                    t.type === 'Return' ? 'bg-orange-100 text-orange-700' :
                                    t.type === 'Handover' ? 'bg-purple-100 text-purple-700' :
                                    t.type === 'Installment Down' ? 'bg-amber-100 text-amber-700' :
                                    'bg-gray-100 text-gray-700'
                                  }`}>
                                    {t.type}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-sm font-mono text-gray-900">{t.reference}</td>
                                <td className="px-4 py-3 text-sm text-gray-600">{formatDate(t.date)}</td>
                                <td className="px-4 py-3 text-sm text-gray-600 capitalize">{t.payment_method}</td>
                                <td className="px-4 py-3 text-sm text-right font-medium">
                                  <span className={t.type === 'Expense' || t.type === 'Return' ? 'text-red-600' : 'text-green-600'}>
                                    {t.type === 'Expense' || t.type === 'Return' ? '-' : '+'}{formatCurrency(t.amount)}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        {transactions.length > 0 && (
                          <tfoot className="bg-slate-100 border-t-2">
                            <tr>
                              <td className="px-4 py-3 text-sm font-bold text-gray-900" colSpan={4}>Total</td>
                              <td className="px-4 py-3 text-sm font-bold text-right text-gray-900">
                                {formatCurrency(
                                  transactions.reduce((sum, t) => {
                                    if (t.type === 'Expense' || t.type === 'Return') {
                                      return sum - t.amount;
                                    }
                                    return sum + t.amount;
                                  }, 0)
                                )}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Cash Tab (Drawer) */}
              {activeTab === 'cash' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Opening Balance</p>
                      <p className="text-2xl font-bold text-gray-900">{formatCurrency(financialData.opening_balance)}</p>
                    </div>
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Drawer Sales</p>
                      <p className="text-2xl font-bold text-green-600">{formatCurrency(financialData.total_cash_sales)}</p>
                    </div>
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Collections (Drawer)</p>
                      <p className="text-2xl font-bold text-cyan-600">{formatCurrency(financialData.drawer_collections)}</p>
                    </div>
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Total Drawer</p>
                      <p className="text-2xl font-bold text-blue-600">{formatCurrency(financialData.drawer_total)}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Expenses</p>
                      <p className="text-2xl font-bold text-red-600">{formatCurrency(financialData.total_expenses)}</p>
                    </div>
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Returns</p>
                      <p className="text-2xl font-bold text-orange-600">{formatCurrency(financialData.total_returns)}</p>
                    </div>
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Handed Over</p>
                      <p className="text-2xl font-bold text-purple-600">{formatCurrency(financialData.total_handed_over)}</p>
                    </div>
                  </div>
                  <div className="glass rounded-xl p-6 bg-emerald-50">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-emerald-700">Actual Cash in Drawer</p>
                        <p className="text-3xl font-bold text-emerald-800">{formatCurrency(financialData.actual_cash)}</p>
                      </div>
                      <Banknote className="w-12 h-12 text-emerald-300" />
                    </div>
                  </div>
                  
                  {/* Drawer Transactions Table */}
                  <div className="mt-8">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Drawer Transactions Breakdown</h3>
                    <div className="glass rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead className="bg-slate-50 border-b">
                            <tr>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Type</th>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Reference</th>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Method</th>
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {drawerTransactions.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                                  No cash transactions found for the selected period
                                </td>
                              </tr>
                            ) : (
                              drawerTransactions.map((t, i) => (
                                <tr key={i} className="hover:bg-slate-50">
                                  <td className="px-4 py-3">
                                    <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                                      t.type === 'Sale' ? 'bg-green-100 text-green-700' :
                                      t.type === 'Collection' ? 'bg-cyan-100 text-cyan-700' :
                                      t.type === 'Expense' ? 'bg-red-100 text-red-700' :
                                      t.type === 'Return' ? 'bg-orange-100 text-orange-700' :
                                      t.type === 'Handover' ? 'bg-purple-100 text-purple-700' :
                                      t.type === 'Installment Down' ? 'bg-amber-100 text-amber-700' :
                                      'bg-gray-100 text-gray-700'
                                    }`}>
                                      {t.type}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-sm font-mono text-gray-900">{t.reference}</td>
                                  <td className="px-4 py-3 text-sm text-gray-600">{formatDate(t.date)}</td>
                                  <td className="px-4 py-3 text-sm text-gray-600 capitalize">{t.payment_method}</td>
                                  <td className="px-4 py-3 text-sm text-right font-medium">
                                    <span className={t.type === 'Expense' || t.type === 'Return' || t.type === 'Handover' ? 'text-red-600' : 'text-green-600'}>
                                      {t.type === 'Expense' || t.type === 'Return' || t.type === 'Handover' ? '-' : '+'}{formatCurrency(t.amount)}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                          {drawerTransactions.length > 0 && (
                            <tfoot className="bg-slate-100 border-t-2">
                              <tr>
                                <td className="px-4 py-3 text-sm font-bold text-gray-900" colSpan={4}>Net Total</td>
                                <td className="px-4 py-3 text-sm font-bold text-right text-gray-900">
                                  {formatCurrency(
                                    drawerTransactions.reduce((sum, t) => {
                                      if (t.type === 'Expense' || t.type === 'Return' || t.type === 'Handover') {
                                        return sum - t.amount;
                                      }
                                      return sum + t.amount;
                                    }, 0)
                                  )}
                                </td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Bank Tab */}
              {activeTab === 'bank' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Bank Sales</p>
                      <p className="text-2xl font-bold text-purple-600">{formatCurrency(financialData.total_transfer_sales)}</p>
                    </div>
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Installment Down (Bank)</p>
                      <p className="text-2xl font-bold text-amber-600">{formatCurrency(financialData.inst_down_bank)}</p>
                    </div>
                    <div className="glass rounded-xl p-5">
                      <p className="text-sm text-gray-500 mb-2">Collections (Bank)</p>
                      <p className="text-2xl font-bold text-cyan-600">{formatCurrency(financialData.bank_collections)}</p>
                    </div>
                  </div>
                  <div className="glass rounded-xl p-6 bg-blue-50">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-blue-700">Total Bank Payments</p>
                        <p className="text-3xl font-bold text-blue-800">
                          {formatCurrency(financialData.bank_total)}
                        </p>
                      </div>
                      <CreditCard className="w-12 h-12 text-blue-300" />
                    </div>
                  </div>
                  
                  {/* Bank Transactions Table */}
                  <div className="mt-8">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Bank Transactions Breakdown</h3>
                    <div className="glass rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead className="bg-slate-50 border-b">
                            <tr>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Type</th>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Reference</th>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Method</th>
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {bankTransactions.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                                  No bank transactions found for the selected period
                                </td>
                              </tr>
                            ) : (
                              bankTransactions.map((t, i) => (
                                <tr key={i} className="hover:bg-slate-50">
                                  <td className="px-4 py-3">
                                    <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                                      t.type === 'Sale' ? 'bg-green-100 text-green-700' :
                                      t.type === 'Collection' ? 'bg-cyan-100 text-cyan-700' :
                                      t.type === 'Installment Down' ? 'bg-amber-100 text-amber-700' :
                                      'bg-gray-100 text-gray-700'
                                    }`}>
                                      {t.type}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-sm font-mono text-gray-900">{t.reference}</td>
                                  <td className="px-4 py-3 text-sm text-gray-600">{formatDate(t.date)}</td>
                                  <td className="px-4 py-3 text-sm text-gray-600 capitalize">{t.payment_method}</td>
                                  <td className="px-4 py-3 text-sm text-right font-medium">
                                    <span className="text-green-600">
                                      +{formatCurrency(t.amount)}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                          {bankTransactions.length > 0 && (
                            <tfoot className="bg-slate-100 border-t-2">
                              <tr>
                                <td className="px-4 py-3 text-sm font-bold text-gray-900" colSpan={4}>Net Total</td>
                                <td className="px-4 py-3 text-sm font-bold text-right text-gray-900">
                                  {formatCurrency(
                                    bankTransactions.reduce((sum, t) => sum + t.amount, 0)
                                  )}
                                </td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
