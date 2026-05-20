import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import {
  Plus, Search, Pencil, X, Loader2, Target, Calendar,
  DollarSign, Check, AlertCircle, BarChart3, Users,
  TrendingUp, Clock
} from 'lucide-react';

interface CommissionPeriod {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  target_amount: number;
  is_active: boolean;
  created_at: string;
}

interface Employee {
  id: string;
  full_name: string;
  employee_code: string;
  position: string;
  store_id: string | null;
}

export default function SalesTargets() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [activeTab, setActiveTab] = useState<'periods' | 'calculate'>('periods');

  // Periods
  const [periods, setPeriods] = useState<CommissionPeriod[]>([]);
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<CommissionPeriod | null>(null);
  const [periodForm, setPeriodForm] = useState({ name: '', start_date: '', end_date: '', target_amount: 0, is_active: true });

  // Calculate
  const [calcPeriod, setCalcPeriod] = useState<string>('');
  const [calcResults, setCalcResults] = useState<any[]>([]);
  const [calculating, setCalculating] = useState(false);
  const [calcDone, setCalcDone] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);

  useEffect(() => { fetchPeriods(); fetchEmployees(); }, []);

  const fetchPeriods = async () => {
    try {
      const data = await db.commission_periods
        .orderBy('start_date')
        .reverse()
        .toArray();
      if (data) setPeriods(data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const fetchEmployees = async () => {
    try {
      const data = await db.employees
        .filter((e: any) => e.is_active !== false && !e.deleted_at)
        .sortBy('full_name');
      if (data) setEmployees(data);
    } catch (err) { console.error(err); }
  };

  // Period CRUD
  const openAddPeriod = () => {
    setEditingPeriod(null);
    setPeriodForm({ name: '', start_date: '', end_date: '', target_amount: 0, is_active: true });
    setShowPeriodModal(true);
  };

  const openEditPeriod = (p: CommissionPeriod) => {
    setEditingPeriod(p);
    setPeriodForm({
      name: p.name,
      start_date: p.start_date?.split('T')[0],
      end_date: p.end_date?.split('T')[0],
      target_amount: p.target_amount || 0,
      is_active: p.is_active
    });
    setShowPeriodModal(true);
  };

  const savePeriod = async () => {
    if (!periodForm.name || !periodForm.start_date || !periodForm.end_date || !periodForm.target_amount) {
      setError('All fields are required'); return;
    }
    try {
      setSaving(true); setError(null);

      if (editingPeriod?.id) {
        await db.commission_periods.update(editingPeriod.id, {
          name: periodForm.name,
          start_date: periodForm.start_date,
          end_date: periodForm.end_date,
          target_amount: periodForm.target_amount,
          is_active: periodForm.is_active,
          sync_status: 'pending_update',
          updated_at: nowISO(),
        } as any);
        await syncQueue.enqueue('commission_periods', 'UPDATE', editingPeriod.id, {
          name: periodForm.name, start_date: periodForm.start_date, end_date: periodForm.end_date,
          target_amount: periodForm.target_amount, is_active: periodForm.is_active,
        }, { id: editingPeriod.id });
      } else {
        const id = crypto.randomUUID();
        await db.commission_periods.add({
          id,
          ...createBaseEntity(),
          name: periodForm.name,
          start_date: periodForm.start_date,
          end_date: periodForm.end_date,
          target_amount: periodForm.target_amount,
          is_active: periodForm.is_active,
        } as any);
        await syncQueue.enqueue('commission_periods', 'INSERT', id, {
          name: periodForm.name, start_date: periodForm.start_date, end_date: periodForm.end_date,
          target_amount: periodForm.target_amount, is_active: periodForm.is_active,
        });
      }

      setShowPeriodModal(false);
      fetchPeriods();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  // Calculate Commission (client-side, bypasses stale PostgREST schema cache)
  const calculateCommission = async () => {
    if (!calcPeriod) { setError('Select a period'); return; }
    try {
      setCalculating(true); setError(null); setCalcDone(false);

      // Fetch period data from Dexie
      const period = await db.commission_periods.get(calcPeriod) as any;
      if (!period) throw new Error('Period not found');

      const v_period_start = period.start_date;
      const v_period_end = period.end_date;
      const v_team_target = period.target_amount || 0;

      // Fetch active employees from local Dexie
      const employees: any[] = await db.employees
        .filter((e: any) => e.is_active !== false && !e.deleted_at)
        .toArray();
      if (!employees || employees.length === 0) throw new Error('No active employees');

      // Fetch completed sales in the period from local Dexie
      const periodStart = new Date(v_period_start + 'T00:00:00');
      const periodEnd = new Date(v_period_end + 'T23:59:59');
      const sales: any[] = await db.sales
        .filter((s: any) => {
          if (s.deleted_at) return false;
          if (s.status !== 'completed') return false;
          const d = new Date(s.created_at);
          if (d < periodStart || d > periodEnd) return false;
          return true;
        })
        .toArray();

      // Filter locally for paid_amount >= total_amount
      const allSales = sales.filter(s => Number(s.paid_amount) >= Number(s.total_amount));

      // Fetch sales returns in the period from local Dexie
      const returns: any[] = await db.sales_returns
        .filter((r: any) => {
          if (r.deleted_at) return false;
          const d = new Date(r.created_at);
          if (d < periodStart || d > periodEnd) return false;
          return true;
        })
        .toArray();

      const totalReturns = (returns || []).reduce((sum, r) => sum + Number(r.total_amount), 0);

      // Build map of sale_id → total return amount for that sale
      const returnMap: Record<string, number> = {};
      (returns || []).forEach(r => {
        returnMap[r.sale_id] = (returnMap[r.sale_id] || 0) + Number(r.total_amount);
      });

      // Net total store sales = all completed sales minus returns
      const grossStoreSales = allSales.reduce((s, sale) => s + Number(sale.total_amount), 0);
      const v_total_store_sales = Math.max(grossStoreSales - totalReturns, 0);

      // Per-employee target share (equal split)
      const v_employee_count = employees.length;
      const v_emp_target_share = v_employee_count > 0 ? v_team_target / v_employee_count : 0;

      // Team achievement %
      const v_team_achievement_pct = v_team_target > 0
        ? Math.round((v_total_store_sales / v_team_target) * 10000) / 100
        : 0;

      // Commission rate based on team achievement
      let v_commission_rate = 0;
      let v_gross_commission = 0;
      if (v_team_target > 0 && v_team_achievement_pct >= 80 && v_team_achievement_pct <= 100) {
        v_commission_rate = 3;
        v_gross_commission = Math.round(v_total_store_sales * 0.03 * 100) / 100;
      } else if (v_team_achievement_pct > 100) {
        v_commission_rate = 5;
        v_gross_commission = Math.round(v_total_store_sales * 0.05 * 100) / 100;
      }

      const v_manager_count = employees.filter(e => e.position === 'manager').length;
      const v_associate_count = employees.filter(e => e.position === 'sales_associate').length;
      const v_total_weight = (v_manager_count * 4) + (v_associate_count * 3);

      // Calculate for each employee
      const results = employees.map(e => {
        const weight = e.position === 'manager' ? 4 : 3;
        const split_pct = v_total_weight > 0
          ? Math.round((weight / v_total_weight) * 10000) / 100
          : 0;
        const split_commission = v_total_weight > 0 && v_team_achievement_pct >= 80
          ? Math.round((weight / v_total_weight) * v_gross_commission * 100) / 100
          : 0;
        const net_commission = split_commission;

        // Employee sales = their sales minus returns on their sales
        const empSales = Math.max(
          allSales
            .filter(s => s.employee_id === e.id)
            .reduce((s, sale) => s + Number(sale.total_amount) - (returnMap[sale.id] || 0), 0),
          0
        );

        return {
          employee_id: e.id,
          full_name: e.full_name,
          position: e.position,
          employee_sales: empSales,
          total_store_sales: v_total_store_sales,
          team_target: v_team_target,
          employee_target_share: v_emp_target_share,
          team_achievement_pct: v_team_achievement_pct,
          commission_rate: v_commission_rate,
          gross_commission: v_gross_commission,
          weight,
          total_weights: v_total_weight,
          split_pct,
          split_commission,
          net_commission,
        };
      });

      // Save to commission_calculations via Dexie + sync
      for (const row of results) {
        const calcId = crypto.randomUUID();
        await db.commission_calculations.add({
          id: calcId,
          ...createBaseEntity(),
          employee_id: row.employee_id,
          period_id: calcPeriod,
          employee_sales: row.employee_sales,
          total_store_sales: row.total_store_sales,
          team_target: row.team_target,
          employee_target_share: row.employee_target_share,
          team_achievement_pct: row.team_achievement_pct,
          commission_rate: row.commission_rate,
          gross_commission: row.gross_commission,
          weight: row.weight,
          total_weights: row.total_weights,
          split_pct: row.split_pct,
          split_commission: row.split_commission,
          net_commission: row.net_commission,
          total_payable: row.net_commission,
          status: 'draft',
          calculated_by: userProfile?.id || null
        } as any);
        await syncQueue.enqueue('commission_calculations', 'INSERT', calcId, {
          employee_id: row.employee_id, period_id: calcPeriod,
        });
      }

      setCalcResults(results);
      setCalcDone(true);
    } catch (err: any) { setError(err.message); }
    finally { setCalculating(false); }
  };

  const managerCount = employees.filter(e => e.position === 'manager').length;
  const associateCount = employees.filter(e => e.position === 'sales_associate').length;
  const totalWeight = (managerCount * 4) + (associateCount * 3);

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-300 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-700">Access Restricted</h2>
          <p className="text-slate-500 mt-2">Only administrators can manage targets and commissions.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Target className="w-7 h-7 text-indigo-600" />
          Sales Targets & Commission
        </h1>
        <p className="text-slate-500 text-sm mt-1">Manage commission periods, set team targets, and calculate commissions</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit">
        {(['periods', 'calculate'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === tab ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'
            }`}>
            {tab === 'periods' ? 'Commission Periods' : 'Calculate Commission'}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* ===== PERIODS TAB ===== */}
      {activeTab === 'periods' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <p className="text-sm text-slate-500">{periods.length} period(s) configured</p>
            <button onClick={openAddPeriod} className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all text-sm">
              <Plus className="w-4 h-4" /> New Period
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {periods.map(p => (
              <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-5 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-slate-800">{p.name}</h3>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium mt-1 ${
                      p.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {p.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <button onClick={() => openEditPeriod(p)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1.5 text-sm text-slate-600">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-slate-400" />
                    <span>{new Date(p.start_date).toLocaleDateString()} - {new Date(p.end_date).toLocaleDateString()}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-slate-400" />
                    <span>Team Target: <strong className="text-indigo-600">${Number(p.target_amount || 0).toLocaleString()}</strong></span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Created: {new Date(p.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>
            ))}
            {periods.length === 0 && (
              <div className="col-span-full text-center py-12 text-slate-400">No commission periods yet. Create your first period.</div>
            )}
          </div>
        </div>
      )}

      {/* ===== CALCULATE TAB ===== */}
      {activeTab === 'calculate' && (
        <div>
          <div className="bg-white rounded-2xl border border-slate-200 p-6 mb-6">
            <h2 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-indigo-600" />
              Commission Calculation
            </h2>

            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-end">
              <div className="flex-1">
                <label className="block text-sm font-medium text-slate-700 mb-1">Select Commission Period</label>
                <select value={calcPeriod} onChange={e => setCalcPeriod(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
                  <option value="">Choose a period...</option>
                  {periods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <button onClick={calculateCommission} disabled={!calcPeriod || calculating}
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all disabled:opacity-50 shadow-lg shadow-indigo-500/25">
                {calculating && <Loader2 className="w-4 h-4 animate-spin" />}
                {calculating ? 'Calculating...' : 'Calculate Commission'}
              </button>
            </div>

            {/* Weight Info */}
            {employees.length > 0 && (
              <div className="mt-4 p-3 bg-slate-50 rounded-lg text-sm text-slate-600 flex flex-wrap gap-4">
                <span>Managers: <strong className="text-slate-800">{managerCount}</strong></span>
                <span>Sales Associates: <strong className="text-slate-800">{associateCount}</strong></span>
                <span>Total Weight: <strong className="text-indigo-600">{totalWeight}</strong></span>
                <span>Manager Weight: <strong className="text-purple-600">4</strong></span>
                <span>Associate Weight: <strong className="text-blue-600">3</strong></span>
              </div>
            )}
          </div>

          {calcDone && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-green-50 border-b border-green-200 text-green-700 font-medium flex items-center gap-2">
                <Check className="w-5 h-5" />
                Commission calculated successfully!
              </div>

              {/* Team Summary */}
              {calcResults.length > 0 && (
                <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-200">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div>
                      <span className="text-slate-500">Total Store Sales:</span>
                      <span className="ml-2 font-bold text-green-700">${Number(calcResults[0].total_store_sales).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Team Target:</span>
                      <span className="ml-2 font-bold text-slate-800">${Number(calcResults[0].team_target).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Achievement:</span>
                      <span className={`ml-2 font-bold ${Number(calcResults[0].team_achievement_pct) >= 100 ? 'text-green-600' : Number(calcResults[0].team_achievement_pct) >= 80 ? 'text-yellow-600' : 'text-red-500'}`}>
                        {calcResults[0].team_achievement_pct}%
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Rate:</span>
                      <span className="ml-2 font-bold text-indigo-600">
                        {Number(calcResults[0].commission_rate) > 0 ? `${calcResults[0].commission_rate}%` : '0%'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <table className="w-full">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Employee</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Position</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">My Sales</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Target Share</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Rate</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Weight</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Split %</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Split Commission</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {calcResults.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-800">{r.full_name}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          r.position === 'manager' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          {r.position === 'manager' ? 'Manager' : 'Sales Associate'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-green-700">${Number(r.employee_sales).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-slate-600">${Number(r.employee_target_share).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-medium">
                        {Number(r.commission_rate) > 0 ? (
                          <span className="text-indigo-600">{r.commission_rate}%</span>
                        ) : (
                          <span className="text-slate-400">0%</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">{r.weight}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{r.split_pct}%</td>
                      <td className="px-4 py-3 text-right font-semibold text-indigo-600">${Number(r.split_commission).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-bold text-green-600">${Number(r.net_commission).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Period Modal */}
      {showPeriodModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => !saving && setShowPeriodModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">{editingPeriod ? 'Edit Period' : 'New Commission Period'}</h2>
              <button onClick={() => setShowPeriodModal(false)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Period Name *</label>
                <input type="text" value={periodForm.name} onChange={e => setPeriodForm({...periodForm, name: e.target.value})}
                  placeholder="e.g., March 2025 Commission Period"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Start Date *</label>
                  <input type="date" value={periodForm.start_date} onChange={e => setPeriodForm({...periodForm, start_date: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">End Date *</label>
                  <input type="date" value={periodForm.end_date} onChange={e => setPeriodForm({...periodForm, end_date: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Team Target Amount ($) *</label>
                <input type="number" value={periodForm.target_amount} onChange={e => setPeriodForm({...periodForm, target_amount: Number(e.target.value)})}
                  placeholder="e.g., 100000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
                <p className="text-xs text-slate-400 mt-1">This target will be split equally among active employees</p>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="periodActive" checked={periodForm.is_active} onChange={e => setPeriodForm({...periodForm, is_active: e.target.checked})}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                <label htmlFor="periodActive" className="text-sm text-slate-700">Active</label>
              </div>
              <div className="p-3 bg-amber-50 rounded-lg text-sm text-amber-700">
                <p><strong>Team-Based Commission Rules:</strong></p>
                <ul className="mt-1 space-y-0.5">
                  <li>• Team target is split equally among active employees</li>
                  <li>• Commission based on <strong>total store sales</strong> vs team target</li>
                  <li>• Below 80% achievement: 0%</li>
                  <li>• 80% - 100%: 3% of total store sales</li>
                  <li>• Above 100%: 5% of total store sales</li>
                  <li>• Amount split by position weights (Manager: 4, Associate: 3)</li>
                </ul>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowPeriodModal(false)} disabled={saving} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100">Cancel</button>
              <button onClick={savePeriod} disabled={saving}
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingPeriod ? 'Update' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
