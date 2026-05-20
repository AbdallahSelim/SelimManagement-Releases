import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { syncQueue } from '../db/sync/queue';
import { 
  Plus, Search, Edit2, Trash2, Loader2, DollarSign, 
  Calendar, Building2, FileText, CheckCircle, X, Filter
} from 'lucide-react';

interface Expense {
  id: string;
  expense_type: string;
  amount: number;
  description: string;
  store_id: string;
  expense_date: string;
  status: string;
  category_name?: string;
  store_name?: string;
  created_at: string;
}

interface ExpenseCategory {
  id: string;
  name: string;
  description: string;
}

interface Store {
  id: string;
  name_en: string;
}

export default function Expenses() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStore, setFilterStore] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [formData, setFormData] = useState({
    expense_type: '',
    amount: '',
    description: '',
    store_id: '',
    expense_date: new Date().toISOString().split('T')[0],
    status: 'approved'
  });
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  const fetchCategories = async () => {
    try {
      const data = await db.expense_categories
        .filter((item: any) => item.is_active === true)
        .toArray();
      setCategories(data as any || []);
    } catch (err) {
      console.error('Error fetching categories:', err);
    }
  };

  const fetchStores = async () => {
    try {
      const data = await db.stores
        .filter((item: any) => item.is_active === true)
        .toArray();
      setStores(data as any || []);
    } catch (err) {
      console.error('Error fetching stores:', err);
    }
  };

  const fetchExpenses = async () => {
    setLoading(true);
    try {
      let data = await db.expenses.toArray();

      // Store scoping for non-admin users
      if (!isAdmin && userProfile?.store_id) {
        data = data.filter(item => item.store_id === userProfile.store_id);
        if (!filterStore) setFilterStore(userProfile.store_id);
      }

      // Apply filters in-memory
      if (filterCategory) {
        data = data.filter(item => item.expense_type === filterCategory);
      }
      if (filterStore) {
        data = data.filter(item => item.store_id === filterStore);
      }
      if (filterStatus) {
        data = data.filter(item => item.status === filterStatus);
      }
      if (filterDateFrom) {
        data = data.filter(item => item.expense_date >= filterDateFrom);
      }
      if (filterDateTo) {
        data = data.filter(item => item.expense_date <= filterDateTo);
      }

      // Sort by expense_date descending
      data.sort((a, b) => b.expense_date.localeCompare(a.expense_date));

      // Enrich with store names
      const enriched = data.map(expense => ({
        ...expense,
        store_name: stores.find(s => s.id === expense.store_id)?.name_en || 'Unknown'
      }));

      setExpenses(enriched);
    } catch (err) {
      console.error('Error fetching expenses:', err);
      setError('Failed to load expenses');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
    fetchStores();
  }, []);

  useEffect(() => {
    if (stores.length > 0) {
      fetchExpenses();
    }
  }, [stores, filterCategory, filterStore, filterStatus, filterDateFrom, filterDateTo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    setError(null);

    try {
      const expenseData = {
        expense_type: formData.expense_type,
        amount: parseFloat(formData.amount),
        description: formData.description,
        store_id: formData.store_id || null,
        expense_date: formData.expense_date,
        status: formData.status,
        created_by: userProfile?.id,
        employee_name: userProfile?.name || 'Unknown'
      };

      if (editingExpense) {
        await db.expenses.update(editingExpense.id, {
          ...expenseData,
          updated_at: new Date().toISOString(),
          sync_status: 'pending_update',
        } as any);
        await syncQueue.enqueue('expenses', 'UPDATE', editingExpense.id, expenseData, { id: editingExpense.id });
      } else {
        const expenseId = crypto.randomUUID();
        await db.expenses.add({
          id: expenseId,
          ...expenseData,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          deleted_at: null,
          sync_status: 'pending_create',
          device_id: 'local',
          branch_id: null,
          version: 1,
          last_synced_at: null,
          receipt_url: '',
        } as any);
        await syncQueue.enqueue('expenses', 'INSERT', expenseId, expenseData);
      }

      setShowForm(false);
      setEditingExpense(null);
      resetForm();
      fetchExpenses();
    } catch (err: any) {
      console.error('Error saving expense:', err);
      setError(err.message || 'Failed to save expense');
    } finally {
      setProcessing(false);
    }
  };

  const handleEdit = (expense: Expense) => {
    setEditingExpense(expense);
    setFormData({
      expense_type: expense.expense_type,
      amount: expense.amount.toString(),
      description: expense.description || '',
      store_id: expense.store_id || '',
      expense_date: expense.expense_date,
      status: expense.status
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this expense?')) return;

    try {
      await db.expenses.update(id, {
        deleted_at: new Date().toISOString(),
        sync_status: 'pending_delete',
      } as any);
      fetchExpenses();
    } catch (err: any) {
      console.error('Error deleting expense:', err);
      setError(err.message || 'Failed to delete expense');
    }
  };

  const resetForm = () => {
    setFormData({
      expense_type: '',
      amount: '',
      description: '',
      store_id: '',
      expense_date: new Date().toISOString().split('T')[0],
      status: 'approved'
    });
    setEditingExpense(null);
  };

  // Filter expenses by search
  const filteredExpenses = expenses.filter(expense => {
    if (!searchQuery) return true;
    const search = searchQuery.toLowerCase();
    return (
      expense.expense_type?.toLowerCase().includes(search) ||
      expense.description?.toLowerCase().includes(search) ||
      expense.store_name?.toLowerCase().includes(search)
    );
  });

  // Calculate totals
  const totals = filteredExpenses.reduce((acc, exp) => ({
    total: acc.total + (exp.amount || 0),
    approved: acc.approved + (exp.status === 'approved' ? (exp.amount || 0) : 0),
    pending: acc.pending + (exp.status === 'pending' ? (exp.amount || 0) : 0)
  }), { total: 0, approved: 0, pending: 0 });

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <DollarSign className="w-6 h-6 text-red-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Expense Management</h1>
            <p className="text-sm text-gray-500">Track and manage business expenses</p>
          </div>
        </div>
        <button
          onClick={() => { resetForm(); setShowForm(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass rounded-xl p-5">
          <p className="text-sm text-gray-500">Total Expenses</p>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(totals.total)}</p>
        </div>
        <div className="glass rounded-xl p-5">
          <p className="text-sm text-gray-500">Approved</p>
          <p className="text-2xl font-bold text-emerald-600">{formatCurrency(totals.approved)}</p>
        </div>
        <div className="glass rounded-xl p-5">
          <p className="text-sm text-gray-500">Pending</p>
          <p className="text-2xl font-bold text-amber-600">{formatCurrency(totals.pending)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search expenses..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
          >
            <option value="">All Categories</option>
            {categories.map(cat => (
              <option key={cat.id} value={cat.name}>{cat.name}</option>
            ))}
          </select>

          <select
            value={filterStore}
            onChange={(e) => setFilterStore(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
          >
            <option value="">All Stores</option>
            {stores.map(store => (
              <option key={store.id} value={store.id}>{store.name_en}</option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
          >
            <option value="">All Status</option>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>

          <input
            type="date"
            value={filterDateFrom}
            onChange={(e) => setFilterDateFrom(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            placeholder="From"
          />

          <input
            type="date"
            value={filterDateTo}
            onChange={(e) => setFilterDateTo(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            placeholder="To"
          />
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Expenses Table */}
      <div className="glass rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-red-600 mx-auto" />
            <p className="mt-4 text-gray-500">Loading expenses...</p>
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="p-12 text-center">
            <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-gray-900">No Expenses Found</h3>
            <p className="text-gray-500">Add your first expense to get started.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Category</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Description</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Store</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Amount</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600">Status</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredExpenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {new Date(expense.expense_date).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-700">
                        {expense.expense_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">{expense.description || '-'}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{expense.store_name || '-'}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-red-600">
                      {formatCurrency(expense.amount)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                        expense.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                        expense.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                        'bg-red-100 text-red-700'
                      }`}>
                        {expense.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleEdit(expense)}
                          className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(expense.id)}
                          className="p-1 text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between p-6 border-b">
              <h2 className="text-xl font-bold text-gray-900">
                {editingExpense ? 'Edit Expense' : 'Add New Expense'}
              </h2>
              <button onClick={() => { setShowForm(false); resetForm(); }} className="p-2 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Category *</label>
                <select
                  value={formData.expense_type}
                  onChange={(e) => setFormData({ ...formData, expense_type: e.target.value })}
                  required
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                >
                  <option value="">Select category</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.name}>{cat.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Amount (NAD) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                  required
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                  placeholder="0.00"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Description</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                  rows={3}
                  placeholder="Expense description..."
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Store</label>
                <select
                  value={formData.store_id}
                  onChange={(e) => setFormData({ ...formData, store_id: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                >
                  <option value="">General (No specific store)</option>
                  {stores.map(store => (
                    <option key={store.id} value={store.id}>{store.name_en}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Date *</label>
                <input
                  type="date"
                  value={formData.expense_date}
                  onChange={(e) => setFormData({ ...formData, expense_date: e.target.value })}
                  required
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Status</label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                >
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="submit"
                  disabled={processing}
                  className="flex-1 flex items-center justify-center gap-2 bg-red-600 text-white py-2 rounded-lg font-semibold hover:bg-red-700 disabled:opacity-50"
                >
                  {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                  {processing ? 'Saving...' : (editingExpense ? 'Update' : 'Add Expense')}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowForm(false); resetForm(); }}
                  className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
