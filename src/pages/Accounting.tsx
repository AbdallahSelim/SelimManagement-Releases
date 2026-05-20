import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import {
  BookOpen, Calculator, Search, Filter,
  Plus, Eye, Edit2, Trash2, Download,
  TrendingUp, TrendingDown, Loader2,
  Calendar, DollarSign, BarChart3, FileText,
  ChevronLeft, ChevronRight, X, Save,
  RefreshCw, PieChart, CreditCard, ClipboardCheck, Wallet
} from 'lucide-react';

interface JournalEntry {
  id: string;
  entry_number: string;
  entry_date: string;
  description: string;
  reference_number: string;
  total_debit: number;
  total_credit: number;
  status: string;
  created_by: string;
  created_at: string;
  items: JournalEntryItem[];
}

interface JournalEntryItem {
  id: string;
  account_id: string;
  account_name: string;
  debit_amount: number;
  credit_amount: number;
  description: string;
  line_number: number;
}

interface ChartOfAccount {
  id: string;
  account_code: string;
  account_name: string;
  account_type: string;
  level: number;
  balance_type: string;
  normal_balance: string;
  current_balance: number;
  is_active: boolean;
  parent_account_id: string;
}

interface AccountBalance {
  account_code: string;
  account_name: string;
  account_type: string;
  debit_total: number;
  credit_total: number;
  current_balance: number;
  normal_balance: string;
}

interface FinancialStatementItem {
  account_code: string;
  account_name: string;
  amount: number;
  level: number;
  is_total?: boolean;
}

const ITEMS_PER_PAGE = 10;

export default function Accounting() {
  const { userProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('journal');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Journal Entries
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedEntry, setSelectedEntry] = useState<JournalEntry | null>(null);
  const [showEntryDetail, setShowEntryDetail] = useState(false);

  // Chart of Accounts
  const [chartOfAccounts, setChartOfAccounts] = useState<ChartOfAccount[]>([]);

  // Trial Balance (computed)
  const [trialBalance, setTrialBalance] = useState<AccountBalance[]>([]);

  // Income Statement
  const [incomeStatement, setIncomeStatement] = useState<FinancialStatementItem[]>([]);
  const [netIncome, setNetIncome] = useState(0);

  // Balance Sheet
  const [balanceSheet, setBalanceSheet] = useState<FinancialStatementItem[]>([]);
  const [totalAssets, setTotalAssets] = useState(0);
  const [totalLiabilities, setTotalLiabilities] = useState(0);
  const [totalEquity, setTotalEquity] = useState(0);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modals
  const [showJournalModal, setShowJournalModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);

  // Journal form
  const [journalForm, setJournalForm] = useState({
    entry_date: new Date().toISOString().split('T')[0],
    description: '',
    reference_number: '',
    items: [{ account_id: '', debit_amount: 0, credit_amount: 0, description: '' }]
  });

  // Account form
  const [accountForm, setAccountForm] = useState({
    account_code: '',
    account_name: '',
    account_type: 'asset',
    level: 2,
    normal_balance: 'debit',
    parent_account_id: '',
    current_balance: 0
  });

  const accountTypes = ['asset', 'liability', 'equity', 'revenue', 'expense'];

  const fetchData = async () => {
    setLoading(true);
    await Promise.all([
      fetchJournalEntries(),
      fetchChartOfAccounts(),
      computeTrialBalance(),
    ]);
    setLoading(false);
  };

  // Fetch journal entries
  const fetchJournalEntries = async () => {
    try {
      const q = searchQuery.toLowerCase();
      const query = db.journal_entries.orderBy('created_at').reverse().filter(e => {
        let match = true;
        if (searchQuery) {
          match = match && ((e.entry_number || '').toLowerCase().includes(q) || (e.description || '').toLowerCase().includes(q));
        }
        if (statusFilter !== 'all') {
          match = match && e.status === statusFilter;
        }
        if (dateFrom) {
          match = match && e.entry_date >= dateFrom;
        }
        if (dateTo) {
          match = match && e.entry_date <= dateTo;
        }
        return match;
      });

      const count = await query.count();
      setTotalCount(count);

      const from = (currentPage - 1) * ITEMS_PER_PAGE;
      const pagedEntries = await query.offset(from).limit(ITEMS_PER_PAGE).toArray();

      const entriesWithItems = await Promise.all(pagedEntries.map(async (entry: any) => {
        let items: JournalEntryItem[] = [];
        try {
          const lines = await db.journal_entry_lines
            .where('journal_entry_id').equals(entry.id)
            .sortBy('line_number');
          items = (lines || []).map((l: any) => ({
            id: l.id,
            account_id: l.account_id,
            account_name: '',
            debit_amount: l.debit_amount || 0,
            credit_amount: l.credit_amount || 0,
            description: l.description || '',
            line_number: l.line_number || 0
          }));

          if (items.length > 0) {
            const accountIds = [...new Set(items.map(i => i.account_id))];
            const accounts = await db.chart_of_accounts
              .where('id').anyOf(accountIds)
              .toArray();
            const accMap = new Map(accounts?.map(a => [a.id, a.account_name]) || []);
            items = items.map(i => ({ ...i, account_name: accMap.get(i.account_id) || 'Unknown' }));
          }
        } catch (e) { /* table might not exist */ }

        return {
          id: entry.id,
          entry_number: entry.entry_number,
          entry_date: entry.entry_date,
          description: entry.description,
          reference_number: entry.reference_number,
          total_debit: entry.total_debit || 0,
          total_credit: entry.total_credit || 0,
          status: entry.status || 'draft',
          created_by: entry.created_by,
          created_at: entry.created_at,
          items
        };
      }));

      setJournalEntries(entriesWithItems);
    } catch (err: any) {
      console.error('Error fetching journal entries:', err?.message || err);
      setJournalEntries([]);
    }
  };

  // Fetch chart of accounts
  const fetchChartOfAccounts = async () => {
    try {
      const data = await db.chart_of_accounts
        .orderBy('account_code')
        .toArray();
      setChartOfAccounts(data || []);
    } catch (err) {
      console.error('Error fetching chart of accounts:', err);
      setChartOfAccounts([]);
    }
  };

  // Compute trial balance from chart_of_accounts and journal_entry_lines
  const computeTrialBalance = async () => {
    try {
      const accounts = await db.chart_of_accounts
        .orderBy('account_code')
        .toArray();

      if (!accounts || accounts.length === 0) {
        setTrialBalance([]);
        return;
      }

      const balances: AccountBalance[] = accounts.map((a: any) => ({
        account_code: a.account_code,
        account_name: a.account_name,
        account_type: a.account_type,
        debit_total: 0,
        credit_total: 0,
        current_balance: a.current_balance || 0,
        normal_balance: a.normal_balance || 'debit'
      }));

      // Try to get actual totals from journal_entry_lines
      try {
        const lines = await db.journal_entry_lines.toArray();

        if (lines) {
          const totals: Record<string, { debit: number; credit: number }> = {};
          lines.forEach((l: any) => {
            if (!totals[l.account_id]) totals[l.account_id] = { debit: 0, credit: 0 };
            totals[l.account_id].debit += l.debit_amount || 0;
            totals[l.account_id].credit += l.credit_amount || 0;
          });

          balances.forEach(b => {
            const account = accounts.find((a: any) => a.account_code === b.account_code);
            if (account && totals[account.id]) {
              b.debit_total = totals[account.id].debit;
              b.credit_total = totals[account.id].credit;
              b.current_balance = account.normal_balance === 'debit'
                ? b.debit_total - b.credit_total
                : b.credit_total - b.debit_total;
            }
          });
        }
      } catch (e) { /* lines table might not exist */ }

      setTrialBalance(balances);
    } catch (err) {
      console.error('Error computing trial balance:', err);
      setTrialBalance([]);
    }
  };

  // Compute Income Statement
  const computeIncomeStatement = () => {
    const revenue = trialBalance.filter(a => a.account_type === 'revenue');
    const expenses = trialBalance.filter(a => a.account_type === 'expense');

    const items: FinancialStatementItem[] = [];

    // Revenue section
    if (revenue.length > 0) {
      items.push({ account_code: '', account_name: 'REVENUE', amount: 0, level: 0, is_total: false });
      let totalRev = 0;
      revenue.forEach(r => {
        items.push({ account_code: r.account_code, account_name: r.account_name, amount: r.current_balance, level: 1 });
        totalRev += r.current_balance;
      });
      items.push({ account_code: '', account_name: 'Total Revenue', amount: totalRev, level: 0, is_total: true });
      items.push({ account_code: '', account_name: '', amount: 0, level: 0 });
    }

    // Expense section
    if (expenses.length > 0) {
      items.push({ account_code: '', account_name: 'EXPENSES', amount: 0, level: 0, is_total: false });
      let totalExp = 0;
      expenses.forEach(e => {
        items.push({ account_code: e.account_code, account_name: e.account_name, amount: e.current_balance, level: 1 });
        totalExp += e.current_balance;
      });
      items.push({ account_code: '', account_name: 'Total Expenses', amount: totalExp, level: 0, is_total: true });
      items.push({ account_code: '', account_name: '', amount: 0, level: 0 });
    }

    const rev = revenue.reduce((s, r) => s + r.current_balance, 0);
    const exp = expenses.reduce((s, e) => s + e.current_balance, 0);
    const net = rev - exp;
    setNetIncome(net);

    items.push({ account_code: '', account_name: 'NET INCOME', amount: net, level: 0, is_total: false });
    items.push({ account_code: '', account_name: net >= 0 ? 'Net Profit' : 'Net Loss', amount: Math.abs(net), level: 1 });
    setIncomeStatement(items);
  };

  // Compute Balance Sheet
  const computeBalanceSheet = () => {
    const assets = trialBalance.filter(a => a.account_type === 'asset');
    const liabilities = trialBalance.filter(a => a.account_type === 'liability');
    const equity = trialBalance.filter(a => a.account_type === 'equity');

    const items: FinancialStatementItem[] = [];

    // Assets
    if (assets.length > 0) {
      items.push({ account_code: '', account_name: 'ASSETS', amount: 0, level: 0, is_total: false });
      let total = 0;
      assets.forEach(a => {
        items.push({ account_code: a.account_code, account_name: a.account_name, amount: Math.abs(a.current_balance), level: 1 });
        total += Math.abs(a.current_balance);
      });
      items.push({ account_code: '', account_name: 'Total Assets', amount: total, level: 0, is_total: true });
      setTotalAssets(total);
      items.push({ account_code: '', account_name: '', amount: 0, level: 0 });
    }

    // Liabilities
    if (liabilities.length > 0) {
      items.push({ account_code: '', account_name: 'LIABILITIES', amount: 0, level: 0, is_total: false });
      let total = 0;
      liabilities.forEach(l => {
        items.push({ account_code: l.account_code, account_name: l.account_name, amount: Math.abs(l.current_balance), level: 1 });
        total += Math.abs(l.current_balance);
      });
      items.push({ account_code: '', account_name: 'Total Liabilities', amount: total, level: 0, is_total: true });
      setTotalLiabilities(total);
      items.push({ account_code: '', account_name: '', amount: 0, level: 0 });
    }

    // Equity
    if (equity.length > 0) {
      items.push({ account_code: '', account_name: 'EQUITY', amount: 0, level: 0, is_total: false });
      let total = 0;
      equity.forEach(e => {
        items.push({ account_code: e.account_code, account_name: e.account_name, amount: Math.abs(e.current_balance), level: 1 });
        total += Math.abs(e.current_balance);
      });
      // Add net income to equity
      if (netIncome !== 0) {
        items.push({ account_code: '', account_name: 'Retained Earnings (Net Income)', amount: Math.abs(netIncome), level: 1 });
        total += Math.abs(netIncome);
      }
      items.push({ account_code: '', account_name: 'Total Equity', amount: total, level: 0, is_total: true });
      setTotalEquity(total);
    }

    setBalanceSheet(items);
  };

  useEffect(() => {
    fetchData();
  }, [currentPage, searchQuery, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    if (trialBalance.length > 0) {
      computeIncomeStatement();
      computeBalanceSheet();
    }
  }, [trialBalance]);

  const handleCreateJournalEntry = async () => {
    if (!journalForm.description.trim() || journalForm.items.length === 0) return;
    setSaving(true);
    try {
      // Generate entry number
      const entryNumber = `JE-${Date.now()}`;
      const totalDebit = journalForm.items.reduce((s, i) => s + (i.debit_amount || 0), 0);
      const totalCredit = journalForm.items.reduce((s, i) => s + (i.credit_amount || 0), 0);

      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        alert('Total debit must equal total credit');
        setSaving(false);
        return;
      }

      const entryId = crypto.randomUUID();
      await dbAdd('journal_entries', {
        id: entryId,
        entry_number: entryNumber,
        entry_date: journalForm.entry_date,
        description: journalForm.description,
        reference_number: journalForm.reference_number || null,
        total_debit: totalDebit,
        total_credit: totalCredit,
        status: 'posted',
        created_by: userProfile?.user_id
      });

      // Insert journal lines
      for (const [idx, item] of journalForm.items.entries()) {
        await dbAdd('journal_entry_lines', {
          id: crypto.randomUUID(),
          journal_entry_id: entryId,
          account_id: item.account_id,
          debit_amount: item.debit_amount || 0,
          credit_amount: item.credit_amount || 0,
          description: item.description || journalForm.description,
          line_number: idx + 1
        });
      }

      setShowJournalModal(false);
      setJournalForm({
        entry_date: new Date().toISOString().split('T')[0],
        description: '',
        reference_number: '',
        items: [{ account_id: '', debit_amount: 0, credit_amount: 0, description: '' }]
      });
      await fetchData();
    } catch (err: any) {
      console.error('Error creating journal entry:', err?.message || err);
      alert('Error creating journal entry: ' + (err?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAccount = async () => {
    if (!accountForm.account_code.trim() || !accountForm.account_name.trim()) return;
    setSaving(true);
    try {
      await dbAdd('chart_of_accounts', {
        account_code: accountForm.account_code,
        account_name: accountForm.account_name,
        account_type: accountForm.account_type,
        level: accountForm.level,
        normal_balance: accountForm.normal_balance,
        parent_account_id: accountForm.parent_account_id || null,
        current_balance: accountForm.current_balance || 0,
        is_active: true
      });

      setShowAccountModal(false);
      setAccountForm({
        account_code: '', account_name: '',
        account_type: 'asset', level: 2, normal_balance: 'debit',
        parent_account_id: '', current_balance: 0
      });
      await fetchChartOfAccounts();
    } catch (err: any) {
      console.error('Error creating account:', err?.message || err);
      alert('Error creating account: ' + (err?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const addJournalLine = () => {
    setJournalForm(f => ({
      ...f,
      items: [...f.items, { account_id: '', debit_amount: 0, credit_amount: 0, description: '' }]
    }));
  };

  const updateJournalLine = (idx: number, field: string, value: any) => {
    setJournalForm(f => {
      const items = [...f.items];
      items[idx] = { ...items[idx], [field]: value };
      return { ...f, items };
    });
  };

  const removeJournalLine = (idx: number) => {
    setJournalForm(f => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));
  };

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;
  const formatDate = (date: string) => date ? new Date(date).toLocaleDateString() : '';

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'posted': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-700">Posted</span>;
      case 'draft': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-700">Draft</span>;
      case 'reversed': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700">Reversed</span>;
      case 'cancelled': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">Cancelled</span>;
      default: return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">{status}</span>;
    }
  };

  const getAccountTypeBadge = (type: string) => {
    switch (type) {
      case 'asset': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-700">Asset</span>;
      case 'liability': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-purple-100 text-purple-700">Liability</span>;
      case 'equity': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-700">Equity</span>;
      case 'revenue': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-700">Revenue</span>;
      case 'expense': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700">Expense</span>;
      default: return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">{type}</span>;
    }
  };

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);
  const trialTotalDebit = trialBalance.reduce((s, a) => s + a.debit_total, 0);
  const trialTotalCredit = trialBalance.reduce((s, a) => s + a.credit_total, 0);

  const Modal = ({ title, onClose, children }: any) => (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold text-gray-900">{title}</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">{children}</div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-100 rounded-xl">
            <BookOpen className="w-6 h-6 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Accounting System</h1>
            <p className="text-sm text-gray-500">General ledger, chart of accounts, and financial reporting</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl">
        <div className="flex border-b border-slate-200 overflow-x-auto">
          {[
            { id: 'journal', label: 'Journal Entries', icon: FileText },
            { id: 'chart', label: 'Chart of Accounts', icon: BookOpen },
            { id: 'trial', label: 'Trial Balance', icon: Calculator },
            { id: 'income', label: 'Income Statement', icon: TrendingUp },
            { id: 'balance', label: 'Balance Sheet', icon: PieChart },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap flex items-center gap-2 ${
                activeTab === tab.id
                  ? 'text-indigo-600 border-b-2 border-indigo-600'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {/* Journal Entries Tab */}
          {activeTab === 'journal' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input type="text" placeholder="Search entries..." value={searchQuery}
                    onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                    className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg" />
                </div>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-4 py-2 border border-slate-200 rounded-lg">
                  <option value="all">All Status</option>
                  <option value="posted">Posted</option>
                  <option value="draft">Draft</option>
                  <option value="reversed">Reversed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <div className="flex gap-2">
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-4 py-2 border border-slate-200 rounded-lg" />
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-4 py-2 border border-slate-200 rounded-lg" />
                </div>
                <button onClick={() => setShowJournalModal(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
                  <Plus className="w-4 h-4" /> New Entry
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {journalEntries.length === 0 ? (
                  <div className="p-12 text-center">
                    <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500">No journal entries found</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Entry #</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Description</th>
                          <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Debit</th>
                          <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Credit</th>
                          <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Status</th>
                          <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {journalEntries.map(entry => (
                          <tr key={entry.id} className="hover:bg-slate-50">
                            <td className="px-6 py-4"><span className="font-mono font-medium text-gray-900">{entry.entry_number}</span></td>
                            <td className="px-6 py-4 text-sm text-gray-600">{formatDate(entry.entry_date)}</td>
                            <td className="px-6 py-4">
                              <p className="text-sm text-gray-900">{entry.description}</p>
                              {entry.reference_number && <p className="text-xs text-gray-500">Ref: {entry.reference_number}</p>}
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-right text-gray-900">{formatCurrency(entry.total_debit)}</td>
                            <td className="px-6 py-4 text-sm font-medium text-right text-gray-900">{formatCurrency(entry.total_credit)}</td>
                            <td className="px-6 py-4 text-center">{getStatusBadge(entry.status)}</td>
                            <td className="px-6 py-4 text-right">
                              <button onClick={() => { setSelectedEntry(entry); setShowEntryDetail(true); }} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg">
                                <Eye className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="px-6 py-4 border-t flex items-center justify-between">
                    <p className="text-sm text-gray-600">Page {currentPage} of {totalPages}</p>
                    <div className="flex gap-2">
                      <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40">
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40">
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Chart of Accounts Tab */}
          {activeTab === 'chart' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-semibold text-gray-900">Chart of Accounts</h2>
                <button onClick={() => setShowAccountModal(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
                  <Plus className="w-4 h-4" /> Add Account
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {chartOfAccounts.length === 0 ? (
                  <div className="p-12 text-center">
                    <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500">No chart of accounts found</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Code</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Account Name</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Type</th>
                          <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Level</th>
                          <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Normal</th>
                          <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                          <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {chartOfAccounts.map(account => (
                          <tr key={account.id} className="hover:bg-slate-50">
                            <td className="px-6 py-4 font-mono font-medium text-gray-900">{account.account_code}</td>
                            <td className="px-6 py-4">
                              <p className="text-sm font-medium text-gray-900">{account.account_name}</p>
                            </td>
                            <td className="px-6 py-4">{getAccountTypeBadge(account.account_type)}</td>
                            <td className="px-6 py-4 text-sm text-center text-gray-600">{account.level}</td>
                            <td className="px-6 py-4 text-center">
                              <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                                account.normal_balance === 'debit' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                              }`}>{account.normal_balance}</span>
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-right">
                              <span className={account.current_balance >= 0 ? 'text-green-600' : 'text-red-600'}>
                                {formatCurrency(account.current_balance)}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"><Eye className="w-4 h-4" /></button>
                                <button className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg"><Edit2 className="w-4 h-4" /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Trial Balance Tab */}
          {activeTab === 'trial' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-semibold text-gray-900">Trial Balance</h2>
                <button className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100">
                  <Download className="w-4 h-4" /> Export
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {trialBalance.length === 0 ? (
                  <div className="p-12 text-center">
                    <Calculator className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500">No trial balance data available</p>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Code</th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Account</th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Type</th>
                            <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Debit</th>
                            <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Credit</th>
                            <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {trialBalance.map(account => (
                            <tr key={account.account_code} className="hover:bg-slate-50">
                              <td className="px-6 py-4 font-mono font-medium text-gray-900">{account.account_code}</td>
                              <td className="px-6 py-4 text-sm text-gray-900">{account.account_name}</td>
                              <td className="px-6 py-4">{getAccountTypeBadge(account.account_type)}</td>
                              <td className="px-6 py-4 text-sm font-medium text-right text-gray-900">{formatCurrency(account.debit_total)}</td>
                              <td className="px-6 py-4 text-sm font-medium text-right text-gray-900">{formatCurrency(account.credit_total)}</td>
                              <td className="px-6 py-4 text-sm font-medium text-right">
                                <span className={account.current_balance >= 0 ? 'text-green-600' : 'text-red-600'}>
                                  {formatCurrency(account.current_balance)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="border-t-2 border-slate-300 bg-slate-50 px-6 py-4">
                      <div className="flex justify-between items-center font-semibold">
                        <span>Total</span>
                        <div className="flex items-center gap-8">
                          <span className="text-green-600">{formatCurrency(trialTotalDebit)}</span>
                          <span className="text-red-600">{formatCurrency(trialTotalCredit)}</span>
                          <span className={trialTotalDebit - trialTotalCredit === 0 ? 'text-green-600' : 'text-red-600'}>
                            {formatCurrency(trialTotalDebit - trialTotalCredit)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Income Statement Tab */}
          {activeTab === 'income' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-gray-900">Income Statement</h2>
              {incomeStatement.length === 0 ? (
                <div className="p-12 text-center">
                  <TrendingUp className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500">No data available. Add revenue and expense accounts first.</p>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <tbody>
                        {incomeStatement.map((item, idx) => (
                          <tr key={idx} className={`${item.is_total ? 'bg-slate-50 font-bold border-t-2' : ''} ${item.account_name === '' ? 'h-4' : ''}`}>
                            <td className={`px-6 py-2 ${item.level === 0 ? 'font-semibold' : ''} ${item.level === 1 ? 'pl-12' : ''}`}>
                              {item.account_name || ''}
                            </td>
                            <td className={`px-6 py-2 text-right ${item.is_total ? 'border-t-2' : ''}`}>
                              {item.amount !== 0 ? formatCurrency(item.amount) : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Balance Sheet Tab */}
          {activeTab === 'balance' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-gray-900">Balance Sheet</h2>
              {balanceSheet.length === 0 ? (
                <div className="p-12 text-center">
                  <PieChart className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500">No data available. Add asset, liability, and equity accounts first.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <tbody>
                          {balanceSheet.map((item, idx) => (
                            <tr key={idx} className={`${item.is_total ? 'bg-slate-50 font-bold border-t-2' : ''} ${item.account_name === '' ? 'h-4' : ''}`}>
                              <td className={`px-6 py-2 ${item.level === 0 ? 'font-semibold' : ''} ${item.level === 1 ? 'pl-12' : ''}`}>
                                {item.account_name || ''}
                              </td>
                              <td className={`px-6 py-2 text-right ${item.is_total ? 'border-t-2' : ''}`}>
                                {item.amount !== 0 ? formatCurrency(item.amount) : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Summary Card */}
                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <h3 className="font-semibold text-gray-900">Financial Position Summary</h3>
                    <div className="space-y-3">
                      <div className="flex justify-between items-center p-3 bg-blue-50 rounded-lg">
                        <span className="font-medium text-blue-700">Total Assets</span>
                        <span className="font-bold text-blue-700">{formatCurrency(totalAssets)}</span>
                      </div>
                      <div className="flex justify-between items-center p-3 bg-purple-50 rounded-lg">
                        <span className="font-medium text-purple-700">Total Liabilities</span>
                        <span className="font-bold text-purple-700">{formatCurrency(totalLiabilities)}</span>
                      </div>
                      <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                        <span className="font-medium text-green-700">Total Equity</span>
                        <span className="font-bold text-green-700">{formatCurrency(totalEquity)}</span>
                      </div>
                      <div className="border-t pt-3 mt-3">
                        <div className="flex justify-between items-center p-3 bg-indigo-50 rounded-lg">
                          <span className="font-bold text-indigo-700">Assets = Liabilities + Equity</span>
                          <span className={`font-bold ${Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01 ? 'text-green-600' : 'text-red-600'}`}>
                            {formatCurrency(totalAssets)} = {formatCurrency(totalLiabilities + totalEquity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Journal Entry Detail Modal */}
      {showEntryDetail && selectedEntry && (
        <Modal title={`Journal Entry #${selectedEntry.entry_number}`} onClose={() => setShowEntryDetail(false)}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div><p className="text-xs text-gray-500">Entry Date</p><p className="font-semibold">{formatDate(selectedEntry.entry_date)}</p></div>
            <div><p className="text-xs text-gray-500">Status</p>{getStatusBadge(selectedEntry.status)}</div>
            <div><p className="text-xs text-gray-500">Total Debit</p><p className="font-semibold text-green-600">{formatCurrency(selectedEntry.total_debit)}</p></div>
            <div><p className="text-xs text-gray-500">Total Credit</p><p className="font-semibold text-blue-600">{formatCurrency(selectedEntry.total_credit)}</p></div>
          </div>
          <div><p className="text-xs text-gray-500">Description</p><p className="font-medium">{selectedEntry.description}</p></div>
          <div>
            <h3 className="font-semibold mb-3">Journal Items</h3>
            <div className="bg-slate-50 rounded-xl overflow-hidden">
              <table className="w-full">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600">Account</th>
                    <th className="px-4 py-2 text-right text-xs font-semibold text-gray-600">Debit</th>
                    <th className="px-4 py-2 text-right text-xs font-semibold text-gray-600">Credit</th>
                    <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedEntry.items.map((item, index) => (
                    <tr key={item.id || index} className="border-b border-slate-200 last:border-b-0">
                      <td className="px-4 py-3">
                        <p className="font-medium text-sm">{item.account_name}</p>
                        <p className="text-xs text-gray-500 font-mono">{item.account_id}</p>
                      </td>
                      <td className="px-4 py-3 text-right">{item.debit_amount > 0 && <span className="font-medium text-green-600">{formatCurrency(item.debit_amount)}</span>}</td>
                      <td className="px-4 py-3 text-right">{item.credit_amount > 0 && <span className="font-medium text-blue-600">{formatCurrency(item.credit_amount)}</span>}</td>
                      <td className="px-4 py-3 text-sm text-gray-600">{item.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}

      {/* Create Journal Entry Modal */}
      {showJournalModal && (
        <Modal title="Create Journal Entry" onClose={() => setShowJournalModal(false)}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Entry Date</label>
              <input type="date" value={journalForm.entry_date} onChange={e => setJournalForm(f => ({ ...f, entry_date: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Reference #</label>
              <input type="text" value={journalForm.reference_number} onChange={e => setJournalForm(f => ({ ...f, reference_number: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" placeholder="Optional" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <input type="text" value={journalForm.description} onChange={e => setJournalForm(f => ({ ...f, description: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" placeholder="Journal entry description" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-700">Journal Lines</label>
              <button onClick={addJournalLine} className="text-xs text-indigo-600 hover:text-indigo-700 font-medium">+ Add Line</button>
            </div>
            <div className="space-y-2">
              {journalForm.items.map((item, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <select value={item.account_id} onChange={e => updateJournalLine(idx, 'account_id', e.target.value)} className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm">
                    <option value="">Select account</option>
                    {chartOfAccounts.filter(a => a.is_active !== false).map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.account_code} - {acc.account_name}</option>
                    ))}
                  </select>
                  <input type="number" placeholder="Debit" value={item.debit_amount || ''} onChange={e => updateJournalLine(idx, 'debit_amount', parseFloat(e.target.value) || 0)} className="w-28 px-3 py-2 border border-slate-200 rounded-lg text-sm text-right" />
                  <input type="number" placeholder="Credit" value={item.credit_amount || ''} onChange={e => updateJournalLine(idx, 'credit_amount', parseFloat(e.target.value) || 0)} className="w-28 px-3 py-2 border border-slate-200 rounded-lg text-sm text-right" />
                  <input type="text" placeholder="Desc" value={item.description} onChange={e => updateJournalLine(idx, 'description', e.target.value)} className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                  {journalForm.items.length > 1 && (
                    <button onClick={() => removeJournalLine(idx)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-between text-sm font-medium">
            <span>Total Debit: <span className="text-green-600">{formatCurrency(journalForm.items.reduce((s, i) => s + (i.debit_amount || 0), 0))}</span></span>
            <span>Total Credit: <span className="text-blue-600">{formatCurrency(journalForm.items.reduce((s, i) => s + (i.credit_amount || 0), 0))}</span></span>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setShowJournalModal(false)} className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100">Cancel</button>
            <button onClick={handleCreateJournalEntry} disabled={saving} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <Save className="w-4 h-4" /> Post Entry
            </button>
          </div>
        </Modal>
      )}

      {/* Create Account Modal */}
      {showAccountModal && (
        <Modal title="Add Chart of Account" onClose={() => setShowAccountModal(false)}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Account Code *</label>
              <input type="text" value={accountForm.account_code} onChange={e => setAccountForm(f => ({ ...f, account_code: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" placeholder="e.g. 1000" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Account Type</label>
              <select value={accountForm.account_type} onChange={e => setAccountForm(f => ({ ...f, account_type: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                {accountTypes.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Account Name (EN) *</label>
            <input type="text" value={accountForm.account_name} onChange={e => setAccountForm(f => ({ ...f, account_name: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" placeholder="Account name in English" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Account Name (AR)</label>
            <input type="text" value={accountForm.account_name_ar} onChange={e => setAccountForm(f => ({ ...f, account_name_ar: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" placeholder="اسم الحساب بالعربية" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Normal Balance</label>
              <select value={accountForm.normal_balance} onChange={e => setAccountForm(f => ({ ...f, normal_balance: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                <option value="debit">Debit</option>
                <option value="credit">Credit</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Level</label>
              <select value={accountForm.level} onChange={e => setAccountForm(f => ({ ...f, level: parseInt(e.target.value) }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                <option value={1}>1 - Header</option>
                <option value={2}>2 - Sub Header</option>
                <option value={3}>3 - Detail</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Parent Account (Optional)</label>
            <select value={accountForm.parent_account_id} onChange={e => setAccountForm(f => ({ ...f, parent_account_id: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
              <option value="">None (Top Level)</option>
              {chartOfAccounts.filter(a => a.level < 3).map(acc => (
                <option key={acc.id} value={acc.id}>{acc.account_code} - {acc.account_name}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setShowAccountModal(false)} className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100">Cancel</button>
            <button onClick={handleCreateAccount} disabled={saving} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <Save className="w-4 h-4" /> Create Account
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
