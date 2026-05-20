import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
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
  Search, Loader2, FileText, DollarSign, Check, X, AlertCircle,
  Calendar, Users, Building2, Filter, Download, Plus, Printer, Eye
} from 'lucide-react';

interface PayrollRecord {
  id: string;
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
  employee?: any;
}

interface Employee {
  id: string;
  full_name: string;
  employee_code: string;
  position: string;
  base_salary: number;
  store_id: string;
}

interface Store {
  id: string;
  name_en: string;
}

export default function Payroll() {
  const { userProfile } = useAuth();
  const navigate = useNavigate();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStore, setFilterStore] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterMonth, setFilterMonth] = useState(new Date().toISOString().slice(0, 7));

  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [payRes, empRes, storeRes] = await Promise.all([
        db.payroll.orderBy('period_start').reverse().limit(50).toArray(),
        db.employees.orderBy('full_name').toArray(),
        db.stores.filter((item: any) => item.is_active === true).toArray()
      ]);

      const enriched = payRes.map(r => ({
        ...r,
        employee: empRes.find(e => e.id === r.employee_id)
      }));
      setRecords(enriched);
      setEmployees(empRes);
      setStores(storeRes.map(s => ({ id: s.id, name_en: s.name_en })));
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const handleGeneratePayroll = async () => {
    try {
      setGenerating(true); setError(null);
      const activeEmployees = employees.filter(e => e.is_active !== false);
      const periodStart = filterMonth + '-01';
      const endDate = new Date(new Date(filterMonth + '-01').getFullYear(), new Date(filterMonth + '-01').getMonth() + 1, 0).toISOString().slice(0, 10);
      const periodEnd = endDate;
      const nextPeriodStart = new Date(endDate);
      nextPeriodStart.setDate(nextPeriodStart.getDate() + 1);
      const periodEndNext = nextPeriodStart.toISOString();

      // Pre-fetch bonuses, deductions, and commission calculations for all employees
      const allBonuses = await db.employee_bonuses
        .filter((b: any) => !b.deleted_at && b.approval_status === 'approved' && b.bonus_date >= periodStart && b.bonus_date <= periodEnd)
        .toArray();
      const allDeductions = await db.employee_deductions
        .filter((d: any) => !d.deleted_at && d.approval_status === 'approved' && d.deduction_date >= periodStart && d.deduction_date <= periodEnd)
        .toArray();
      const allCommissions = await db.commission_calculations
        .filter((c: any) => !c.deleted_at)
        .toArray();

      let success = 0;
      for (const emp of activeEmployees) {
        const existing = await db.payroll
          .filter((p: any) => p.employee_id === emp.id && p.period_start === periodStart && !p.deleted_at)
          .first();
        if (existing) continue;

        // Calculate commission: use commission_calculations if available, otherwise compute from sales
        const empCommission = allCommissions.find((c: any) => c.employee_id === emp.id);
        let commissionAmount = 0;
        if (empCommission) {
          commissionAmount = empCommission.net_commission || empCommission.gross_commission || 0;
        } else {
          // Fallback: calculate commission based on store sales
          const storeSales = await db.sales
            .filter((s: any) => {
              if (s.deleted_at) return false;
              if (s.store_id !== emp.store_id) return false;
              if (s.status !== 'completed') return false;
              if (s.created_at < periodStart + 'T00:00:00' || s.created_at >= periodEndNext) return false;
              return true;
            })
            .toArray();
          const totalStoreSales = storeSales.reduce((sum: number, s: any) => sum + (s.total_amount || 0), 0);
          commissionAmount = totalStoreSales * 0.02; // 2% commission as default
        }

        // Sum bonuses
        const empBonuses = allBonuses.filter((b: any) => b.employee_id === emp.id);
        const bonusAmount = empBonuses.reduce((sum: number, b: any) => sum + (b.amount || 0), 0);

        // Sum deductions
        const empDeductions = allDeductions.filter((d: any) => d.employee_id === emp.id);
        const deductionTotal = empDeductions.reduce((sum: number, d: any) => sum + (d.amount || 0), 0);

        // Overtime: compute from attendance overtime_hours * overtime_rate
        const attendance = await db.employee_attendance
          .filter((a: any) => {
            if (a.deleted_at) return false;
            if (a.employee_id !== emp.id) return false;
            if (a.date < periodStart || a.date > periodEnd) return false;
            return true;
          })
          .toArray();
        const totalOvertimeHours = attendance.reduce((sum: number, a: any) => sum + (a.overtime_hours || 0), 0);
        const overtimeAmount = totalOvertimeHours * (emp.overtime_rate || 0);

        // Tax deduction: simple calculation (e.g., 5% of gross)
        const baseSalary = emp.base_salary || 0;
        const grossPay = baseSalary + commissionAmount + bonusAmount + overtimeAmount;
        const taxDeduction = grossPay * 0.05;
        const totalDeductions = deductionTotal + taxDeduction;
        const netPay = grossPay - totalDeductions;

        await dbAdd('payroll', {
          employee_id: emp.id,
          period_start: periodStart,
          period_end: periodEnd,
          base_salary: baseSalary,
          commission_amount: commissionAmount,
          bonus_amount: bonusAmount,
          overtime_amount: overtimeAmount,
          gross_pay: grossPay,
          deduction_total: totalDeductions,
          tax_deduction: taxDeduction,
          net_pay: netPay,
          status: 'pending',
          payment_date: '',
          payment_method: '',
          notes: ''
        });
        success++;
      }

      setShowGenerateModal(false);
      fetchData();
    } catch (err: any) { setError(err.message); }
    finally { setGenerating(false); }
  };

  const updateStatus = async (id: string, status: string) => {
    const payload: any = { status };
    if (status === 'paid') {
      payload.payment_date = new Date().toISOString().split('T')[0];
    }
    await dbUpdate('payroll', id, payload);
    fetchData();
  };

  const filtered = records.filter(r => {
    if (filterStore && r.employee?.store_id !== filterStore) return false;
    if (filterStatus && r.status !== filterStatus) return false;
    if (filterMonth && !r.period_start.startsWith(filterMonth) && !r.period_end.startsWith(filterMonth)) return false;
    if (search && !r.employee?.full_name?.toLowerCase().includes(search.toLowerCase()) &&
        !r.employee?.employee_code?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const totals = filtered.reduce((acc, r) => ({
    gross: acc.gross + (r.gross_pay || 0),
    deductions: acc.deductions + (r.deduction_total || 0),
    net: acc.net + (r.net_pay || 0),
    count: acc.count + 1
  }), { gross: 0, deductions: 0, net: 0, count: 0 });

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-300 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-700">Access Restricted</h2>
          <p className="text-slate-500 mt-2">Only administrators can manage payroll.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <DollarSign className="w-7 h-7 text-indigo-600" />
            Payroll Management
          </h1>
          <p className="text-slate-500 text-sm mt-1">Generate, manage, and process employee payroll</p>
        </div>
        <button onClick={() => setShowGenerateModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-500/25">
          <Plus className="w-5 h-5" /> Generate Payroll
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Total Records</div>
          <div className="text-2xl font-bold text-slate-700 mt-1">{totals.count}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Total Gross Pay</div>
          <div className="text-2xl font-bold text-green-600 mt-1">${totals.gross.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Total Deductions</div>
          <div className="text-2xl font-bold text-red-600 mt-1">${totals.deductions.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Total Net Pay</div>
          <div className="text-2xl font-bold text-indigo-600 mt-1">${totals.net.toLocaleString()}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="Search employee..." value={search} onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
        </div>
        <input type="month" value={filterMonth} onChange={e => setFilterMonth(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
        <select value={filterStore} onChange={e => setFilterStore(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
          <option value="">All Stores</option>
          {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="calculated">Calculated</option>
          <option value="approved">Approved</option>
          <option value="paid">Paid</option>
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
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Base</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Commission</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Bonuses</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Deductions</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Net Pay</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr><td colSpan={9} className="text-center py-12 text-slate-400">No payroll records found</td></tr>
                ) : filtered.map(r => (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{r.employee?.full_name || 'Unknown'}</div>
                      <div className="text-xs text-slate-400">{r.employee?.employee_code}</div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600">
                      {new Date(r.period_start).toLocaleDateString()} - {new Date(r.period_end).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">${(r.base_salary || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-green-600">+${(r.commission_amount || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-green-600">+${(r.bonus_amount || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-red-600">-${(r.deduction_total || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-800">${(r.net_pay || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        r.status === 'paid' ? 'bg-green-100 text-green-700' :
                        r.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                        r.status === 'calculated' ? 'bg-purple-100 text-purple-700' :
                        'bg-slate-100 text-slate-500'
                      }`}>{r.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => navigate(`/payslip/${r.id}`)}
                          className="p-1.5 rounded-lg hover:bg-indigo-50 text-slate-400 hover:text-indigo-600" title="View Payslip">
                          <Eye className="w-4 h-4" />
                        </button>
                        {r.status === 'calculated' && (
                          <button onClick={() => updateStatus(r.id, 'approved')}
                            className="px-2.5 py-1.5 bg-blue-600 text-white rounded-lg text-xs hover:bg-blue-700">Approve</button>
                        )}
                        {r.status === 'approved' && (
                          <button onClick={() => updateStatus(r.id, 'paid')}
                            className="px-2.5 py-1.5 bg-green-600 text-white rounded-lg text-xs hover:bg-green-700">Pay</button>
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

      {/* Generate Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => !generating && setShowGenerateModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">Generate Payroll</h2>
              <button onClick={() => setShowGenerateModal(false)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600">This will calculate payroll for all active employees for the selected month.</p>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Payroll Month</label>
                <input type="month" value={filterMonth} onChange={e => setFilterMonth(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div className="p-3 bg-blue-50 rounded-lg text-sm text-blue-700">
                <p><strong>{employees.filter(e => e.is_active !== false).length}</strong> active employees will be processed</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowGenerateModal(false)} disabled={generating} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100">Cancel</button>
              <button onClick={handleGeneratePayroll} disabled={generating}
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50">
                {generating && <Loader2 className="w-4 h-4 animate-spin" />}
                {generating ? 'Generating...' : 'Generate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
