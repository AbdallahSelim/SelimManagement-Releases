import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { createBaseEntity, markUpdated, markDeleted, generateId, nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';

async function dbAdd(table: string, data: any) {
  const entity = { ...createBaseEntity(), ...data, sync_status: 'pending_create' as const };
  await db.table(table).add(entity);
  await syncQueue.enqueue(table, 'create', entity.id, entity);
  return entity.id;
}

async function dbUpdate(table: string, id: string, data: any) {
  const existing = await db.table(table).get(id);
  if (!existing) { console.warn(`dbUpdate: ${table}/${id} not found`); return; }
  const updated = markUpdated(existing);
  await db.table(table).update(id, { ...data, sync_status: 'pending_update' as const, version: updated.version, updated_at: updated.updated_at });
  await syncQueue.enqueue(table, 'update', id, { ...existing, ...data });
}

async function dbSoftDelete(table: string, id: string) {
  const existing = await db.table(table).get(id);
  if (!existing) return;
  const deleted = markDeleted(existing);
  await db.table(table).update(id, { deleted_at: deleted.deleted_at, sync_status: 'pending_delete' as const, version: deleted.version, updated_at: deleted.updated_at });
  await syncQueue.enqueue(table, 'delete', id, { id });
}
import { Wallet, CheckCircle, XCircle, Clock, Banknote, TrendingUp, TrendingDown, ArrowRightLeft, RefreshCw, AlertTriangle, Calendar, Building2 } from 'lucide-react';

interface Handover {
  id: string;
  store_id: string;
  employee_id: string;
  handover_date: string;
  amount: number;
  handover_type: 'admin' | 'bank';
  status: 'pending' | 'accepted' | 'rejected';
  notes: string;
  employee_name?: string;
  store_name?: string;
  created_at?: string;
}

interface Employee {
  id: string;
  full_name: string;
  store_id?: string;
}

interface SessionSummary {
  opening_balance: number;
  cash_sales: number;
  cash_collections: number;
  installment_down_payments: number;
  expenses: number;
  returns: number;
  expected_cash: number;
  handed_over: number;
  remaining: number;
}

export default function CashHandovers() {
  const { userProfile } = useAuth();
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [stores, setStores] = useState<{id: string; name_en: string}[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [session, setSession] = useState<SessionSummary | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [formData, setFormData] = useState({
    amount: '',
    handover_type: 'admin' as 'admin' | 'bank',
    notes: '',
    employee_id: '',
    store_id: ''
  });

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  // Fetch handovers with employee names mapped separately
  const fetchHandovers = async () => {
    try {
      setLoading(true);

      // Fetch roles to map names
      const rolesData = await db.user_roles.toArray();
      const roleMap = new Map(rolesData?.map(r => [r.id, r.name]) || []);
      
      // Fetch employees for admin
      if (isAdmin) {
        const empData = await db.user_roles.toArray();
        setEmployees(empData?.map(r => ({ id: r.id, full_name: r.name, store_id: r.store_id })) || []);
        
        // Also fetch stores for admin
        const storeData = await db.stores.filter(s => s.is_active === true).toArray();
        setStores(storeData.map(s => ({ id: s.id, name_en: s.name_en })) || []);
      }

      // Fetch stores for names
      const storesData = await db.stores.toArray();
      const storeMap = new Map(storesData?.map(s => [s.id, s.name_en]) || []);

      let data = await db.cash_handovers.orderBy('created_at').reverse().toArray();

      if (!isAdmin && userProfile?.id) {
        data = data.filter(h => h.employee_id === userProfile.id);
      }

      const enriched = (data || []).map(h => ({
        ...h,
        employee_name: roleMap.get(h.employee_id) || 'Unknown',
        store_name: storeMap.get(h.store_id) || 'Unknown',
      }));
      setHandovers(enriched);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Calculate today's session summary for the current employee
  const calculateSession = async () => {
    if (!userProfile?.id) return;
    setSessionLoading(true);
    try {
      const empId = userProfile.id;
      const storeId = userProfile.store_id;
      const dateStart = selectedDate + 'T00:00:00';
      const nextDay = new Date(selectedDate);
      nextDay.setDate(nextDay.getDate() + 1);
      const dateEnd = nextDay.toISOString();

      // Get opening balance from last handover
      const lastHandover = await db.cash_handovers
        .filter((h: any) => h.store_id === storeId && !h.deleted_at)
        .reverse()
        .sortBy('created_at');
      const openingBalance = lastHandover.length > 0 ? (lastHandover[0].remaining_balance || 0) : 0;

      // Get today's cash sales
      const todaySales = await db.sales
        .filter((s: any) => {
          if (s.deleted_at) return false;
          if (s.store_id !== storeId) return false;
          if (s.status !== 'completed') return false;
          if (s.created_at < dateStart || s.created_at >= dateEnd) return false;
          return true;
        })
        .toArray();
      const totalCashSales = todaySales
        .filter((s: any) => s.sale_type === 'cash')
        .reduce((sum: number, s: any) => sum + (s.total_amount || 0), 0);

      // Get today's expenses
      const todayExpenses = await db.expenses
        .filter((e: any) => {
          if (e.deleted_at) return false;
          if (e.store_id !== storeId) return false;
          if (e.status !== 'approved') return false;
          if (e.expense_date < selectedDate || e.expense_date > selectedDate) return false;
          return true;
        })
        .toArray();
      const totalExpenses = todayExpenses.reduce((sum: number, e: any) => sum + (e.amount || 0), 0);

      // Get today's returns
      const todayReturns = await db.sales_returns
        .filter((r: any) => {
          if (r.deleted_at) return false;
          if (r.store_id !== storeId) return false;
          if (r.created_at < dateStart || r.created_at >= dateEnd) return false;
          return true;
        })
        .toArray();
      const totalReturns = todayReturns.reduce((sum: number, r: any) => sum + (r.total_amount || 0), 0);

      // Get drawer collections (installment payments with cash-like methods)
      const paymentMethods = await db.payment_methods
        .filter((pm: any) => pm.type === 'cash_like' && !pm.deleted_at)
        .toArray();
      const cashLikeIds = new Set(paymentMethods.map((pm: any) => pm.id));

      const todayCollections = await db.installment_payments
        .filter((c: any) => {
          if (c.deleted_at) return false;
          if (c.store_id !== storeId) return false;
          if (c.payment_date < selectedDate || c.payment_date > selectedDate) return false;
          return true;
        })
        .toArray();
      const drawerCollections = todayCollections
        .filter((c: any) => cashLikeIds.has(c.payment_method))
        .reduce((sum: number, c: any) => sum + (c.amount || 0), 0);

      // Get installment down payments in drawer
      const instDownDrawer = todaySales
        .filter((s: any) => s.sale_type === 'installment' && cashLikeIds.has(s.payment_method))
        .reduce((sum: number, s: any) => sum + (s.down_payment || 0), 0);

      // Get total handovers for the day
      const todayHandovers = await db.cash_handovers
        .filter((h: any) => {
          if (h.deleted_at) return false;
          if (h.store_id !== storeId) return false;
          if (h.handover_date < selectedDate || h.handover_date > selectedDate) return false;
          return true;
        })
        .toArray();
      const totalHandovers = todayHandovers.reduce((sum: number, h: any) => sum + (h.amount || 0), 0);

      const drawerTotal = totalCashSales + drawerCollections + instDownDrawer;
      const expectedCash = openingBalance + drawerTotal - totalExpenses - totalReturns;
      const remaining = expectedCash - totalHandovers;

      setSession({
        opening_balance: openingBalance,
        cash_sales: totalCashSales,
        cash_collections: drawerCollections,
        installment_down_payments: instDownDrawer,
        expenses: totalExpenses,
        returns: totalReturns,
        expected_cash: expectedCash,
        handed_over: totalHandovers,
        remaining: remaining,
      });
    } catch (err) {
      console.error('Session calc error:', err);
    } finally {
      setSessionLoading(false);
    }
  };

  useEffect(() => {
    fetchHandovers();
  }, [userProfile]);

  useEffect(() => {
    calculateSession();
  }, [userProfile, selectedDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // For admin, require employee selection
    if (isAdmin && !formData.employee_id) {
      alert('Please select an employee');
      return;
    }
    
    // For admin, require store selection  
    if (isAdmin && !formData.store_id) {
      alert('Please select a store');
      return;
    }
    
    if (!formData.amount) return;

    try {
      const employeeId = isAdmin ? formData.employee_id : userProfile?.id;
      const storeId = isAdmin ? formData.store_id : userProfile?.store_id;
      
      if (!employeeId || !storeId) {
        alert('Missing employee or store information');
        return;
      }
      
      await dbAdd('cash_handovers', {
        store_id: storeId,
        employee_id: employeeId,
        handover_date: selectedDate,
        amount: parseFloat(formData.amount),
        handover_type: formData.handover_type,
        notes: formData.notes,
        status: 'pending'
      });
      setShowModal(false);
      setFormData({ amount: '', handover_type: 'admin', notes: '', employee_id: '', store_id: '' });
      fetchHandovers();
      calculateSession();
    } catch (err: any) {
      alert('Error creating handover: ' + err.message);
    }
  };

  const updateStatus = async (id: string, newStatus: string) => {
    try {
      await dbUpdate('cash_handovers', id, { status: newStatus });
      fetchHandovers();
      calculateSession();
    } catch (err: any) {
      alert('Error updating status: ' + err.message);
    }
  };

  // Filter handovers for current date view
  const todayHandovers = handovers.filter(h => h.handover_date === selectedDate);
  const otherHandovers = handovers.filter(h => h.handover_date !== selectedDate);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Wallet className="w-8 h-8 text-emerald-600" />
            Cash Handovers
          </h1>
          <p className="text-gray-500 mt-1">Session-based cash tracking with carry-forward balances</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-500" />
            <input
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>
          <button onClick={() => setShowModal(true)} className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 font-medium">
                <Banknote className="w-5 h-5" />
                {isAdmin ? 'New Handover' : 'Submit Handover'}
              </button>
        </div>
      </div>

      {/* Session Summary Cards (for employees) */}
      {!isAdmin && session && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="glass rounded-xl p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-gray-500">Opening Balance</p>
              <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" />
            </div>
            <p className="text-lg font-bold text-gray-900">{formatCurrency(session.opening_balance)}</p>
            <p className="text-[10px] text-gray-400">Carried from previous days</p>
          </div>

          <div className="glass rounded-xl p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-gray-500">Expected Cash in Hand</p>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            </div>
            <p className="text-lg font-bold text-emerald-700">{formatCurrency(session.expected_cash)}</p>
            <p className="text-[10px] text-gray-400">Sales: {formatCurrency(session.cash_sales)} | Coll: {formatCurrency(session.cash_collections)}</p>
          </div>

          <div className="glass rounded-xl p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-gray-500">Already Handed Over</p>
              <Banknote className="w-3.5 h-3.5 text-blue-500" />
            </div>
            <p className="text-lg font-bold text-blue-700">{formatCurrency(session.handed_over)}</p>
          </div>

          <div className={`glass rounded-xl p-4 ${session.remaining > 1 ? 'ring-2 ring-amber-300' : session.remaining < -1 ? 'ring-2 ring-red-300' : 'ring-2 ring-green-300'}`}>
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-gray-500">Remaining to Handover</p>
              {session.remaining > 1 ? <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> : <CheckCircle className="w-3.5 h-3.5 text-green-500" />}
            </div>
            <p className={`text-lg font-bold ${session.remaining > 1 ? 'text-amber-700' : session.remaining < -1 ? 'text-red-700' : 'text-green-700'}`}>
              {formatCurrency(session.remaining)}
            </p>
            <p className="text-[10px] text-gray-400">
              {session.remaining > 1 ? 'Cash still in your drawer' : session.remaining < -1 ? 'Over-handed!' : 'All settled'}
            </p>
          </div>
        </div>
      )}

      {/* Session Detail (for employees, collapsible) */}
      {!isAdmin && session && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-600 mb-2">Session Breakdown</p>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-3 text-xs">
            <div>
              <p className="text-gray-400">Cash Sales</p>
              <p className="font-bold text-emerald-700">{formatCurrency(session.cash_sales)}</p>
            </div>
            <div>
              <p className="text-gray-400">Cash Collections</p>
              <p className="font-bold text-purple-700">{formatCurrency(session.cash_collections)}</p>
            </div>
            <div>
              <p className="text-gray-400">Down Payments</p>
              <p className="font-bold text-violet-700">{formatCurrency(session.installment_down_payments)}</p>
            </div>
            <div>
              <p className="text-gray-400">Expenses</p>
              <p className="font-bold text-red-700">−{formatCurrency(session.expenses)}</p>
            </div>
            <div>
              <p className="text-gray-400">Returns</p>
              <p className="font-bold text-orange-700">−{formatCurrency(session.returns)}</p>
            </div>
            <div>
              <p className="text-gray-400">Net Today</p>
              <p className="font-bold text-indigo-700">{formatCurrency(session.cash_sales + session.cash_collections + session.installment_down_payments - session.expenses - session.returns)}</p>
            </div>
          </div>
        </div>
      )}

      {/* Note */}
      <div className="bg-amber-50 border border-amber-100 p-4 rounded-xl text-amber-800 text-sm">
        <strong>How it works:</strong> Undeposited cash carries forward as tomorrow&apos;s opening balance. Admin must accept/reject each handover. Rejected amounts remain as the employee&apos;s responsibility.
      </div>

      {/* Today's Handovers */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
          <h2 className="font-semibold text-gray-900">Today&apos;s Handovers ({selectedDate})</h2>
        </div>
        {loading ? (
          <div className="p-12 text-center text-gray-500">Loading...</div>
        ) : todayHandovers.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <Banknote className="w-10 h-10 text-gray-300 mx-auto mb-2" />
            <p>No handovers for this date.</p>
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Employee</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Store</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Amount</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Destination</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500">Status</th>
                {isAdmin && <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todayHandovers.map(h => (
                <tr key={h.id} className="hover:bg-slate-50">
                  <td className="px-6 py-4 font-medium">{h.employee_name || 'N/A'}</td>
                  <td className="px-6 py-4 text-sm text-gray-500">{h.store_name}</td>
                  <td className="px-6 py-4 font-bold text-emerald-600">{formatCurrency(h.amount)}</td>
                  <td className="px-6 py-4 uppercase text-xs font-semibold">{h.handover_type}</td>
                  <td className="px-6 py-4 text-center">
                    {h.status === 'pending' && <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded-full text-xs">Pending</span>}
                    {h.status === 'accepted' && <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-full text-xs">Accepted</span>}
                    {h.status === 'rejected' && <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs">Rejected</span>}
                  </td>
                  {isAdmin && (
                    <td className="px-6 py-4 text-right">
                      {h.status === 'pending' && (
                        <div className="flex justify-end gap-2">
                          <button onClick={() => updateStatus(h.id, 'accepted')} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"><CheckCircle className="w-5 h-5" /></button>
                          <button onClick={() => updateStatus(h.id, 'rejected')} className="p-1 text-red-600 hover:bg-red-50 rounded"><XCircle className="w-5 h-5" /></button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Previous Handovers */}
      {otherHandovers.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
            <h2 className="font-semibold text-gray-900">Previous Handovers</h2>
          </div>
          <table className="w-full">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Employee</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Date</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Store</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Amount</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500">Type</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500">Status</th>
                {isAdmin && <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {otherHandovers.slice(0, 20).map(h => (
                <tr key={h.id} className="hover:bg-slate-50">
                  <td className="px-6 py-4 font-medium text-sm">{h.employee_name || 'N/A'}</td>
                  <td className="px-6 py-4 text-sm text-gray-500">{h.handover_date}</td>
                  <td className="px-6 py-4 text-sm text-gray-500">{h.store_name}</td>
                  <td className="px-6 py-4 font-bold text-emerald-600 text-sm">{formatCurrency(h.amount)}</td>
                  <td className="px-6 py-4 uppercase text-xs font-semibold">{h.handover_type}</td>
                  <td className="px-6 py-4 text-center">
                    {h.status === 'pending' && <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded-full text-xs">Pending</span>}
                    {h.status === 'accepted' && <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-full text-xs">Accepted</span>}
                    {h.status === 'rejected' && <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs">Rejected</span>}
                  </td>
                  {isAdmin && (
                    <td className="px-6 py-4 text-right">
                      {h.status === 'pending' && (
                        <div className="flex justify-end gap-2">
                          <button onClick={() => updateStatus(h.id, 'accepted')} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"><CheckCircle className="w-5 h-5" /></button>
                          <button onClick={() => updateStatus(h.id, 'rejected')} className="p-1 text-red-600 hover:bg-red-50 rounded"><XCircle className="w-5 h-5" /></button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex flex-col items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-6 border-b">
              <h2 className="font-bold text-xl">{isAdmin ? 'Create Handover' : 'Handover Cash'}</h2>
              {session && !isAdmin && (
                <p className="text-sm text-gray-500 mt-1">
                  Remaining to handover: <span className="font-bold text-emerald-700">{formatCurrency(session.remaining)}</span>
                </p>
              )}
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {isAdmin && (
                <>
                  <div>
                    <label className="block text-sm font-semibold mb-2">Store</label>
                    <select
                      required
                      value={formData.store_id}
                      onChange={e => setFormData({ ...formData, store_id: e.target.value })}
                      className="w-full px-4 py-2 border rounded-xl"
                    >
                      <option value="">Select Store</option>
                      {stores.map(store => (
                        <option key={store.id} value={store.id}>{store.name_en}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-2">Employee</label>
                    <select
                      required
                      value={formData.employee_id}
                      onChange={e => setFormData({ ...formData, employee_id: e.target.value })}
                      className="w-full px-4 py-2 border rounded-xl"
                    >
                      <option value="">Select Employee</option>
                      {employees.map(emp => (
                        <option key={emp.id} value={emp.id}>{emp.full_name}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div>
                <label className="block text-sm font-semibold mb-2">Amount (NAD)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={formData.amount}
                  onChange={e => setFormData({ ...formData, amount: e.target.value })}
                  placeholder={session ? `Suggested: ${session.remaining.toFixed(2)}` : ''}
                  className="w-full px-4 py-2 border rounded-xl"
                />
                {session && session.remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, amount: session.remaining.toFixed(2) })}
                    className="mt-1 text-xs text-indigo-600 hover:underline"
                  >
                    Use remaining amount ({formatCurrency(session.remaining)})
                  </button>
                )}
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2">Recipient</label>
                <select value={formData.handover_type} onChange={e => setFormData({ ...formData, handover_type: e.target.value as any })} className="w-full px-4 py-2 border rounded-xl">
                  <option value="admin">Handover to Admin</option>
                  <option value="bank">Deposit into Bank Account</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2">Notes</label>
                <input type="text" value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} className="w-full px-4 py-2 border rounded-xl" placeholder="Optional notes..." />
              </div>
              <div className="flex gap-3 pt-4 border-t">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-2 hover:bg-gray-100 border rounded-xl">Cancel</button>
                <button type="submit" className="flex-1 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 font-medium">Submit</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
