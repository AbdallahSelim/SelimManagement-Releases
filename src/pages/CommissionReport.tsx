import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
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
import {
  Search, Loader2, DollarSign, Check, X, AlertCircle,
  FileText, TrendingUp, Users, Calendar, Filter
} from 'lucide-react';

interface CommissionCalculation {
  id: string;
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
  created_at: string;
}

interface Employee {
  id: string;
  full_name: string;
  employee_code: string;
  position: string;
  base_salary: number;
  store_id: string | null;
}

interface CommissionPeriod {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
}

interface Store {
  id: string;
  name_en: string;
}

export default function CommissionReport() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [calculations, setCalculations] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [periods, setPeriods] = useState<CommissionPeriod[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterPeriod, setFilterPeriod] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterStore, setFilterStore] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [calcRes, empRes, periodRes, storeRes] = await Promise.all([
        db.commission_calculations.orderBy('created_at').reverse().toArray(),
        db.employees.orderBy('full_name').toArray(),
        db.commission_periods.orderBy('start_date').reverse().toArray(),
        db.stores.filter((item: any) => item.is_active === true).toArray()
      ]);

      const enriched = calcRes.map(c => ({
        ...c,
        employee: empRes.find(e => e.id === c.employee_id),
        period: periodRes.find(p => p.id === c.period_id),
        base_salary: empRes.find(e => e.id === c.employee_id)?.base_salary || 0
      }));
      setCalculations(enriched);
      setEmployees(empRes);
      setPeriods(periodRes);
      setStores(storeRes.map(s => ({ id: s.id, name_en: s.name_en })));
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      const payload: any = { status };
      if (status === 'paid') payload.paid_at = new Date().toISOString();
      if (status === 'approved') payload.approved_by = userProfile?.id;
      await dbUpdate('commission_calculations', id, payload);
      fetchData();
    } catch (err) { console.error(err); }
  };

  const filteredCalculations = calculations.filter(c => {
    if (filterPeriod && c.period_id !== filterPeriod) return false;
    if (filterStatus && c.status !== filterStatus) return false;
    if (filterStore && c.employee?.store_id !== filterStore) return false;
    if (search && !c.employee?.full_name?.toLowerCase().includes(search.toLowerCase()) &&
        !c.employee?.employee_code?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-300 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-700">Access Restricted</h2>
          <p className="text-slate-500 mt-2">Only administrators can view commission reports.</p>
        </div>
      </div>
    );
  }

  const totalNetCommission = filteredCalculations.reduce((sum, c) => sum + Number(c.net_commission), 0);
  const totalPayable = filteredCalculations.reduce((sum, c) => sum + Number(c.total_payable), 0);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <DollarSign className="w-7 h-7 text-indigo-600" />
          Commission Report
        </h1>
        <p className="text-slate-500 text-sm mt-1">View and manage employee commission calculations</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Total Commission</div>
          <div className="text-2xl font-bold text-indigo-600 mt-1">${totalNetCommission.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Total Payable</div>
          <div className="text-2xl font-bold text-green-600 mt-1">${totalPayable.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Employees</div>
          <div className="text-2xl font-bold text-slate-700 mt-1">{employees.filter(e => e.is_active !== false).length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Periods</div>
          <div className="text-2xl font-bold text-slate-700 mt-1">{periods.length}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="Search employee..." value={search} onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
        </div>
        <select value={filterPeriod} onChange={e => setFilterPeriod(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
          <option value="">All Periods</option>
          {periods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="approved">Approved</option>
          <option value="paid">Paid</option>
        </select>
        <select value={filterStore} onChange={e => setFilterStore(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
          <option value="">All Stores</option>
          {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Employee</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Period</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">My Sales</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Store Sales</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Team Target</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Achieved</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Commission</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Deduction</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Net</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCalculations.length === 0 ? (
                  <tr><td colSpan={11} className="text-center py-12 text-slate-400">No commission records found</td></tr>
                ) : filteredCalculations.map(c => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{c.employee?.full_name || 'Unknown'}</div>
                      <div className="text-xs text-slate-400">{c.employee?.employee_code}</div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600">{c.period?.name || '-'}</td>
                    <td className="px-4 py-3 text-right font-semibold text-green-700">${Number(c.employee_sales).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-slate-600">${Number(c.total_store_sales).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-slate-600">${Number(c.team_target).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-semibold ${
                        Number(c.team_achievement_pct) >= 100 ? 'text-green-600' :
                        Number(c.team_achievement_pct) >= 80 ? 'text-yellow-600' : 'text-red-500'
                      }`}>
                        {c.team_achievement_pct}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-indigo-600">
                      ${Number(c.split_commission).toLocaleString()}
                      <div className="text-xs text-slate-400">({c.commission_rate}% rate)</div>
                    </td>
                    <td className="px-4 py-3 text-right text-red-500">
                      ${Number(c.stock_shortage_deduction || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-800">
                      ${Number(c.net_commission).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        c.status === 'paid' ? 'bg-green-100 text-green-700' :
                        c.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                        'bg-slate-100 text-slate-500'
                      }`}>
                        {c.status === 'paid' ? <Check className="w-3 h-3 mr-1" /> : null}
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {c.status === 'draft' && (
                          <button onClick={() => updateStatus(c.id, 'approved')}
                            className="px-2.5 py-1.5 bg-blue-600 text-white rounded-lg text-xs hover:bg-blue-700 transition-all">
                            Approve
                          </button>
                        )}
                        {c.status === 'approved' && (
                          <button onClick={() => updateStatus(c.id, 'paid')}
                            className="px-2.5 py-1.5 bg-green-600 text-white rounded-lg text-xs hover:bg-green-700 transition-all">
                            Mark Paid
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
