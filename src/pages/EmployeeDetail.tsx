import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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
  ArrowLeft, User, DollarSign, Gift, MinusCircle, Clock,
  BarChart3, FileText, Activity, Loader2, Pencil, Plus,
  X, Check, AlertCircle, Calendar, Phone, Mail, MapPin,
  Hash, Briefcase, Building2, CreditCard, Shield, Save,
  Ban, Trash2, Eye, Download, MessageSquare, Star, Award
} from 'lucide-react';

interface Employee {
  id: string; employee_code: string; full_name: string; phone: string; email: string;
  position: string; position_id: string; base_salary: number; store_id: string | null;
  user_id: string | null; hire_date: string; is_active: boolean; national_id: string;
  address: string; notes: string; created_at: string;
  emergency_contact_name: string; emergency_contact_phone: string;
  bank_name: string; bank_account_number: string; bank_branch: string;
  tax_id: string; contract_type: string; profile_image_url: string;
  overtime_rate: number; vacation_balance: number; sick_leave_balance: number;
}

interface Position { id: string; name_en: string; code: string; commission_weight: number; }
interface Store { id: string; name_en: string; }
interface Bonus { id: string; bonus_type: string; amount: number; reason: string; bonus_date: string; approval_status: string; }
interface Deduction { id: string; deduction_type: string; amount: number; reason: string; deduction_date: string; approval_status: string; }
interface Attendance { id: string; attendance_date: string; clock_in: string; clock_out: string; status: string; late_minutes: number; }
interface Payroll { id: string; period_start: string; period_end: string; base_salary: number; commission_amount: number; bonus_amount: number; gross_pay: number; deduction_total: number; net_pay: number; status: string; }
interface AuditLog { id: string; action_type: string; field_name: string; old_value: string; new_value: string; change_date: string; }

type Tab = 'profile' | 'salary' | 'bonuses' | 'deductions' | 'attendance' | 'reviews' | 'payroll' | 'audit';

export default function EmployeeDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [employee, setEmployee] = useState<Employee | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('profile');
  const [error, setError] = useState<string | null>(null);

  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [deductions, setDeductions] = useState<Deduction[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [payrolls, setPayrolls] = useState<Payroll[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [editForm, setEditForm] = useState<any>({});
  const [showEditModal, setShowEditModal] = useState(false);
  const [showBonusModal, setShowBonusModal] = useState(false);
  const [showDeductionModal, setShowDeductionModal] = useState(false);
  const [bonusForm, setBonusForm] = useState({ bonus_type: 'performance', amount: 0, reason: '', bonus_date: new Date().toISOString().split('T')[0] });
  const [deductionForm, setDeductionForm] = useState({ deduction_type: 'stock_shortage', amount: 0, reason: '', deduction_date: new Date().toISOString().split('T')[0] });

  useEffect(() => {
    if (id) { fetchEmployee(); fetchPositions(); fetchStores(); }
  }, [id]);

  useEffect(() => {
    if (activeTab === 'bonuses' && employee) fetchBonuses();
    else if (activeTab === 'deductions' && employee) fetchDeductions();
    else if (activeTab === 'attendance' && employee) fetchAttendance();
    else if (activeTab === 'payroll' && employee) fetchPayroll();
    else if (activeTab === 'audit' && employee) fetchAuditLog();
  }, [activeTab, employee]);

  const fetchEmployee = async () => {
    try {
      const data = await db.employees.get(id);
      if (!data) throw new Error('Employee not found');
      setEmployee(data);
      setEditForm({
        full_name: data.full_name, phone: data.phone || '', email: data.email || '',
        position_id: data.position_id || '', base_salary: data.base_salary,
        store_id: data.store_id || '', national_id: data.national_id || '',
        address: data.address || '', notes: data.notes || '',
        emergency_contact_name: data.emergency_contact_name || '',
        emergency_contact_phone: data.emergency_contact_phone || '',
        bank_name: data.bank_name || '', bank_account_number: data.bank_account_number || '',
        bank_branch: data.bank_branch || '', tax_id: data.tax_id || '',
        contract_type: data.contract_type || 'permanent',
        overtime_rate: data.overtime_rate || 1.5,
        vacation_balance: data.vacation_balance || 0,
        sick_leave_balance: data.sick_leave_balance || 0,
      });
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  };

  const fetchPositions = async () => {
    const data = await db.employee_positions.filter((item: any) => item.is_active === true).toArray();
    if (data) setPositions(data);
  };

  const fetchStores = async () => {
    const data = await db.stores.filter((item: any) => item.is_active === true).toArray();
    if (data) setStores(data.map(s => ({ id: s.id, name_en: s.name_en })));
  };

  const fetchBonuses = async () => {
    const data = await db.employee_bonuses.where('employee_id').equals(id!).reverse().sortBy('bonus_date');
    if (data) setBonuses(data);
  };

  const fetchDeductions = async () => {
    const data = await db.employee_deductions.where('employee_id').equals(id!).reverse().sortBy('deduction_date');
    if (data) setDeductions(data);
  };

  const fetchAttendance = async () => {
    let data = await db.employee_attendance.where('employee_id').equals(id!).reverse().toArray();
    data = data.slice(0, 30);
    if (data) setAttendance(data);
  };

  const fetchPayroll = async () => {
    let data = await db.payroll.where('employee_id').equals(id!).reverse().sortBy('period_start');
    data = data.slice(0, 12);
    if (data) setPayrolls(data);
  };

  const fetchAuditLog = async () => {
    let data = await db.employee_audit_log.where('employee_id').equals(id!).reverse().toArray();
    data = data.slice(0, 50);
    if (data) setAuditLogs(data);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      await dbUpdate('employees', id!, {
        full_name: editForm.full_name, phone: editForm.phone || null,
        email: editForm.email || null, position_id: editForm.position_id || null,
        base_salary: editForm.base_salary, store_id: editForm.store_id || null,
        national_id: editForm.national_id || null, address: editForm.address || null,
        notes: editForm.notes || null,
        emergency_contact_name: editForm.emergency_contact_name || null,
        emergency_contact_phone: editForm.emergency_contact_phone || null,
        bank_name: editForm.bank_name || null, bank_account_number: editForm.bank_account_number || null,
        bank_branch: editForm.bank_branch || null, tax_id: editForm.tax_id || null,
        contract_type: editForm.contract_type || 'permanent',
        overtime_rate: editForm.overtime_rate, vacation_balance: editForm.vacation_balance,
        sick_leave_balance: editForm.sick_leave_balance,
      });
      setShowEditModal(false);
      fetchEmployee();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  const handleAddBonus = async () => {
    try {
      setSaving(true);
      await dbAdd('employee_bonuses', {
        employee_id: id, bonus_type: bonusForm.bonus_type, amount: bonusForm.amount,
        reason: bonusForm.reason || null, bonus_date: bonusForm.bonus_date,
        approval_status: 'pending'
      });
      setShowBonusModal(false);
      fetchBonuses();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  const handleAddDeduction = async () => {
    try {
      setSaving(true);
      await dbAdd('employee_deductions', {
        employee_id: id, deduction_type: deductionForm.deduction_type, amount: deductionForm.amount,
        reason: deductionForm.reason || null, deduction_date: deductionForm.deduction_date,
        approval_status: 'pending'
      });
      setShowDeductionModal(false);
      fetchDeductions();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  const updateBonusStatus = async (bonusId: string, status: string) => {
    await dbUpdate('employee_bonuses', bonusId, { approval_status: status, paid_at: status === 'paid' ? new Date().toISOString() : null });
    fetchBonuses();
  };

  const updateDeductionStatus = async (dedId: string, status: string) => {
    await dbUpdate('employee_deductions', dedId, { approval_status: status, collected_at: status === 'collected' ? new Date().toISOString() : null });
    fetchDeductions();
  };

  const formatCurrency = (n: number) => `$${(n || 0).toLocaleString()}`;
  const formatDate = (d: string) => d ? new Date(d).toLocaleDateString() : '-';
  const formatDateTime = (d: string) => d ? new Date(d).toLocaleString() : '-';

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: 'profile', label: 'Profile', icon: User },
    { key: 'salary', label: 'Salary', icon: DollarSign },
    { key: 'bonuses', label: 'Bonuses', icon: Gift },
    { key: 'deductions', label: 'Deductions', icon: MinusCircle },
    { key: 'attendance', label: 'Attendance', icon: Clock },
    { key: 'reviews', label: 'Reviews', icon: BarChart3 },
    { key: 'payroll', label: 'Payroll', icon: FileText },
    { key: 'audit', label: 'Audit Trail', icon: Activity },
  ];

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>;
  if (!employee) return <div className="p-6 text-center text-slate-500">Employee not found</div>;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button onClick={() => navigate('/employees')} className="p-2 rounded-xl hover:bg-slate-100 text-slate-400">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center">
              <User className="w-5 h-5 text-indigo-600" />
            </div>
            {employee.full_name}
            <span className="text-sm font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-lg">{employee.employee_code}</span>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${employee.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
              {employee.is_active ? 'Active' : 'Inactive'}
            </span>
          </h1>
        </div>
        {isAdmin && (
          <button onClick={() => setShowEditModal(true)} className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-500/25">
            <Pencil className="w-4 h-4" /> Edit
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === tab.key ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'
              }`}>
              <Icon className="w-4 h-4" /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* PROFILE TAB */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
            <h2 className="font-bold text-slate-800 text-lg">Personal Information</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <InfoRow icon={Hash} label="National ID" value={employee.national_id || '-'} />
              <InfoRow icon={Phone} label="Phone" value={employee.phone || '-'} />
              <InfoRow icon={Mail} label="Email" value={employee.email || '-'} />
              <InfoRow icon={MapPin} label="Address" value={employee.address || '-'} />
              <InfoRow icon={Calendar} label="Hire Date" value={formatDate(employee.hire_date)} />
              <InfoRow icon={Briefcase} label="Contract Type" value={employee.contract_type || 'permanent'} />
            </div>

            <div className="border-t border-slate-100 pt-6">
              <h2 className="font-bold text-slate-800 text-lg mb-4">Emergency Contact</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <InfoRow icon={User} label="Contact Name" value={employee.emergency_contact_name || '-'} />
                <InfoRow icon={Phone} label="Contact Phone" value={employee.emergency_contact_phone || '-'} />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-6">
              <h2 className="font-bold text-slate-800 text-lg mb-4">Bank Details</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <InfoRow icon={Building2} label="Bank Name" value={employee.bank_name || '-'} />
                <InfoRow icon={CreditCard} label="Account Number" value={employee.bank_account_number || '-'} />
                <InfoRow icon={Building2} label="Branch" value={employee.bank_branch || '-'} />
                <InfoRow icon={Shield} label="Tax ID" value={employee.tax_id || '-'} />
              </div>
            </div>

            {employee.notes && (
              <div className="border-t border-slate-100 pt-6">
                <h2 className="font-bold text-slate-800 text-lg mb-2">Notes</h2>
                <p className="text-slate-600 text-sm">{employee.notes}</p>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center">
              <div className="w-24 h-24 rounded-full bg-indigo-100 mx-auto flex items-center justify-center mb-4">
                <User className="w-12 h-12 text-indigo-500" />
              </div>
              <h3 className="font-bold text-slate-800">{employee.full_name}</h3>
              <p className="text-sm text-indigo-600 font-medium bg-indigo-50 inline-block px-3 py-1 rounded-full mt-2">
                {positions.find(p => p.id === employee.position_id)?.name_en || employee.position || 'N/A'}
              </p>
              <div className="mt-4 text-sm text-slate-500">
                <p>Store: {stores.find(s => s.id === employee.store_id)?.name_en || '-'}</p>
                <p>Since: {formatDate(employee.hire_date)}</p>
              </div>
            </div>

            <div className="bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl p-6 text-white">
              <p className="text-indigo-100 text-sm">Current Salary</p>
              <p className="text-3xl font-bold mt-1">{formatCurrency(employee.base_salary)}</p>
              <p className="text-indigo-200 text-xs mt-2">
                Vacation: {employee.vacation_balance || 0}d | Sick: {employee.sick_leave_balance || 0}d
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SALARY TAB */}
      {activeTab === 'salary' && (
        <PayrollSection employeeId={id!} />
      )}

      {/* BONUSES TAB */}
      {activeTab === 'bonuses' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <p className="text-sm text-slate-500">{bonuses.length} bonus record(s)</p>
            {isAdmin && (
              <button onClick={() => setShowBonusModal(true)} className="flex items-center gap-2 px-3 py-2 bg-green-600 text-white rounded-xl hover:bg-green-700 text-sm">
                <Plus className="w-4 h-4" /> Add Bonus
              </button>
            )}
          </div>
          {bonuses.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">No bonuses recorded</div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 border-b">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Type</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Amount</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Reason</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  {isAdmin && <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Actions</th>}
                </tr></thead>
                <tbody className="divide-y">
                  {bonuses.map(b => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-600">{formatDate(b.bonus_date)}</td>
                      <td className="px-4 py-3"><span className="capitalize">{b.bonus_type.replace(/_/g, ' ')}</span></td>
                      <td className="px-4 py-3 text-right font-semibold text-green-600">+{formatCurrency(b.amount)}</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">{b.reason || '-'}</td>
                      <td className="px-4 py-3 text-center">{getStatusBadge(b.approval_status)}</td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          {b.approval_status === 'pending' && (
                            <div className="flex gap-1 justify-end">
                              <button onClick={() => updateBonusStatus(b.id, 'approved')} className="p-1.5 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-200"><Check className="w-3.5 h-3.5" /></button>
                              <button onClick={() => updateBonusStatus(b.id, 'cancelled')} className="p-1.5 bg-red-100 text-red-600 rounded-lg hover:bg-red-200"><X className="w-3.5 h-3.5" /></button>
                            </div>
                          )}
                          {b.approval_status === 'approved' && (
                            <button onClick={() => updateBonusStatus(b.id, 'paid')} className="px-2 py-1 bg-green-600 text-white rounded-lg text-xs">Mark Paid</button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* DEDUCTIONS TAB */}
      {activeTab === 'deductions' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <p className="text-sm text-slate-500">{deductions.length} deduction record(s)</p>
            {isAdmin && (
              <button onClick={() => setShowDeductionModal(true)} className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 text-sm">
                <Plus className="w-4 h-4" /> Add Deduction
              </button>
            )}
          </div>
          {deductions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">No deductions recorded</div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 border-b">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Type</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Amount</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Reason</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  {isAdmin && <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Actions</th>}
                </tr></thead>
                <tbody className="divide-y">
                  {deductions.map(d => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-600">{formatDate(d.deduction_date)}</td>
                      <td className="px-4 py-3"><span className="capitalize">{d.deduction_type.replace(/_/g, ' ')}</span></td>
                      <td className="px-4 py-3 text-right font-semibold text-red-600">-{formatCurrency(d.amount)}</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">{d.reason || '-'}</td>
                      <td className="px-4 py-3 text-center">{getStatusBadge(d.approval_status)}</td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          {d.approval_status === 'pending' && (
                            <div className="flex gap-1 justify-end">
                              <button onClick={() => updateDeductionStatus(d.id, 'approved')} className="p-1.5 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-200"><Check className="w-3.5 h-3.5" /></button>
                              <button onClick={() => updateDeductionStatus(d.id, 'waived')} className="p-1.5 bg-green-100 text-green-600 rounded-lg hover:bg-green-200"><Ban className="w-3.5 h-3.5" /></button>
                            </div>
                          )}
                          {d.approval_status === 'approved' && (
                            <button onClick={() => updateDeductionStatus(d.id, 'collected')} className="px-2 py-1 bg-red-600 text-white rounded-lg text-xs">Collected</button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ATTENDANCE TAB */}
      {activeTab === 'attendance' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <p className="text-sm text-slate-500">Last 30 days</p>
          </div>
          {attendance.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">No attendance records</div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 border-b">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Clock In</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Clock Out</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Late (min)</th>
                </tr></thead>
                <tbody className="divide-y">
                  {attendance.map(a => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-800 font-medium">{formatDate(a.attendance_date)}</td>
                      <td className="px-4 py-3 text-slate-600">{a.clock_in ? formatDateTime(a.clock_in) : '-'}</td>
                      <td className="px-4 py-3 text-slate-600">{a.clock_out ? formatDateTime(a.clock_out) : '-'}</td>
                      <td className="px-4 py-3 text-center">{getStatusBadge(a.status)}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{a.late_minutes || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* REVIEWS TAB */}
      {activeTab === 'reviews' && (
        <PerformanceReviewsSection employeeId={id!} employeeName={employee.full_name} isAdmin={isAdmin} />
      )}

      {/* PAYROLL TAB */}
      {activeTab === 'payroll' && (
        <div>
          {payrolls.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">No payroll records yet</div>
          ) : (
            <div className="space-y-4">
              {payrolls.map(p => (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md transition-shadow">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="font-semibold text-slate-800">
                        {formatDate(p.period_start)} - {formatDate(p.period_end)}
                      </h3>
                      <span className="mt-1 inline-block">{getStatusBadge(p.status)}</span>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-slate-800">{formatCurrency(p.net_pay)}</p>
                      <p className="text-xs text-slate-400">Net Pay</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
                    <div><span className="text-slate-500">Base</span><p className="font-semibold">{formatCurrency(p.base_salary)}</p></div>
                    <div><span className="text-slate-500">Commission</span><p className="font-semibold text-green-600">+{formatCurrency(p.commission_amount)}</p></div>
                    <div><span className="text-slate-500">Bonuses</span><p className="font-semibold text-green-600">+{formatCurrency(p.bonus_amount)}</p></div>
                    <div><span className="text-slate-500">Deductions</span><p className="font-semibold text-red-600">-{formatCurrency(p.deduction_total)}</p></div>
                    <div><span className="text-slate-500">Gross</span><p className="font-semibold">{formatCurrency(p.gross_pay)}</p></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AUDIT TAB */}
      {activeTab === 'audit' && (
        <div>
          {auditLogs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">No audit records yet</div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 border-b">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Action</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Field</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Old Value</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">New Value</th>
                </tr></thead>
                <tbody className="divide-y">
                  {auditLogs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-500 text-xs">{formatDateTime(log.change_date)}</td>
                      <td className="px-4 py-3"><span className="text-xs font-medium uppercase text-slate-600">{log.action_type}</span></td>
                      <td className="px-4 py-3 text-slate-600">{log.field_name || '-'}</td>
                      <td className="px-4 py-3 text-slate-400 text-xs max-w-[200px] truncate">{log.old_value || '-'}</td>
                      <td className="px-4 py-3 text-slate-600 text-xs max-w-[200px] truncate">{log.new_value || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* BONUS MODAL */}
      {showBonusModal && (
        <Modal title="Add Bonus" onClose={() => setShowBonusModal(false)} saving={saving} onSave={handleAddBonus} saveLabel="Add Bonus">
          <FormField label="Bonus Type">
            <select value={bonusForm.bonus_type} onChange={e => setBonusForm({...bonusForm, bonus_type: e.target.value})}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
              <option value="performance">Performance</option>
              <option value="commission_topup">Commission Top-up</option>
              <option value="holiday">Holiday</option>
              <option value="referral">Referral</option>
              <option value="overtime">Overtime</option>
              <option value="other">Other</option>
            </select>
          </FormField>
          <FormField label="Amount ($)">
            <input type="number" value={bonusForm.amount} onChange={e => setBonusForm({...bonusForm, amount: Number(e.target.value)})}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
          </FormField>
          <FormField label="Date">
            <input type="date" value={bonusForm.bonus_date} onChange={e => setBonusForm({...bonusForm, bonus_date: e.target.value})}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
          </FormField>
          <FormField label="Reason">
            <textarea value={bonusForm.reason} onChange={e => setBonusForm({...bonusForm, reason: e.target.value})} rows={2}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
          </FormField>
        </Modal>
      )}

      {/* DEDUCTION MODAL */}
      {showDeductionModal && (
        <Modal title="Add Deduction" onClose={() => setShowDeductionModal(false)} saving={saving} onSave={handleAddDeduction} saveLabel="Add Deduction">
          <FormField label="Deduction Type">
            <select value={deductionForm.deduction_type} onChange={e => setDeductionForm({...deductionForm, deduction_type: e.target.value})}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
              <option value="stock_shortage">Stock Shortage</option>
              <option value="cash_deficit">Cash Deficit</option>
              <option value="advance">Salary Advance</option>
              <option value="loan">Loan</option>
              <option value="penalty">Penalty</option>
              <option value="other">Other</option>
            </select>
          </FormField>
          <FormField label="Amount ($)">
            <input type="number" value={deductionForm.amount} onChange={e => setDeductionForm({...deductionForm, amount: Number(e.target.value)})}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
          </FormField>
          <FormField label="Date">
            <input type="date" value={deductionForm.deduction_date} onChange={e => setDeductionForm({...deductionForm, deduction_date: e.target.value})}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
          </FormField>
          <FormField label="Reason">
            <textarea value={deductionForm.reason} onChange={e => setDeductionForm({...deductionForm, reason: e.target.value})} rows={2}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
          </FormField>
        </Modal>
      )}

      {/* EDIT MODAL */}
      {showEditModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => !saving && setShowEditModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">Edit Employee</h2>
              <button onClick={() => setShowEditModal(false)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField label="Full Name">
                  <input type="text" value={editForm.full_name} onChange={e => setEditForm({...editForm, full_name: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
                <FormField label="Position">
                  <select value={editForm.position_id} onChange={e => setEditForm({...editForm, position_id: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
                    <option value="">Select Position</option>
                    {positions.map(p => <option key={p.id} value={p.id}>{p.name_en}</option>)}
                  </select>
                </FormField>
                <FormField label="Phone">
                  <input type="text" value={editForm.phone} onChange={e => setEditForm({...editForm, phone: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
                <FormField label="Email">
                  <input type="email" value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
                <FormField label="Base Salary ($)">
                  <input type="number" value={editForm.base_salary} onChange={e => setEditForm({...editForm, base_salary: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
                <FormField label="Store">
                  <select value={editForm.store_id} onChange={e => setEditForm({...editForm, store_id: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
                    <option value="">Select Store</option>
                    {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                  </select>
                </FormField>
                <FormField label="National ID">
                  <input type="text" value={editForm.national_id} onChange={e => setEditForm({...editForm, national_id: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
                <FormField label="Contract Type">
                  <select value={editForm.contract_type} onChange={e => setEditForm({...editForm, contract_type: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
                    <option value="permanent">Permanent</option>
                    <option value="contract">Contract</option>
                    <option value="probation">Probation</option>
                    <option value="intern">Intern</option>
                    <option value="temporary">Temporary</option>
                  </select>
                </FormField>
                <FormField label="Overtime Rate (x)">
                  <input type="number" step="0.25" value={editForm.overtime_rate} onChange={e => setEditForm({...editForm, overtime_rate: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
                <FormField label="Vacation Balance (days)">
                  <input type="number" step="0.5" value={editForm.vacation_balance} onChange={e => setEditForm({...editForm, vacation_balance: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
                <FormField label="Sick Leave Balance (days)">
                  <input type="number" step="0.5" value={editForm.sick_leave_balance} onChange={e => setEditForm({...editForm, sick_leave_balance: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </FormField>
              </div>
              <div className="border-t border-slate-100 pt-5">
                <h3 className="font-semibold text-slate-700 mb-4">Emergency Contact</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField label="Contact Name">
                    <input type="text" value={editForm.emergency_contact_name} onChange={e => setEditForm({...editForm, emergency_contact_name: e.target.value})}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </FormField>
                  <FormField label="Contact Phone">
                    <input type="text" value={editForm.emergency_contact_phone} onChange={e => setEditForm({...editForm, emergency_contact_phone: e.target.value})}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </FormField>
                </div>
              </div>
              <div className="border-t border-slate-100 pt-5">
                <h3 className="font-semibold text-slate-700 mb-4">Bank Details</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <FormField label="Bank Name">
                    <input type="text" value={editForm.bank_name} onChange={e => setEditForm({...editForm, bank_name: e.target.value})}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </FormField>
                  <FormField label="Account Number">
                    <input type="text" value={editForm.bank_account_number} onChange={e => setEditForm({...editForm, bank_account_number: e.target.value})}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </FormField>
                  <FormField label="Branch">
                    <input type="text" value={editForm.bank_branch} onChange={e => setEditForm({...editForm, bank_branch: e.target.value})}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </FormField>
                </div>
              </div>
              <FormField label="Address">
                <textarea value={editForm.address} onChange={e => setEditForm({...editForm, address: e.target.value})} rows={2}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
              </FormField>
              <FormField label="Notes">
                <textarea value={editForm.notes} onChange={e => setEditForm({...editForm, notes: e.target.value})} rows={2}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
              </FormField>
            </div>
            <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowEditModal(false)} disabled={saving} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100">Cancel</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="p-2 rounded-lg bg-slate-50"><Icon className="w-4 h-4 text-slate-400" /></div>
      <div><p className="text-xs text-slate-400">{label}</p><p className="text-sm font-medium text-slate-800">{value}</p></div>
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div><label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>{children}</div>
  );
}

function Modal({ title, children, onClose, onSave, saving, saveLabel }: { title: string; children: React.ReactNode; onClose: () => void; onSave: () => void; saving: boolean; saveLabel: string }) {
  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => !saving && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-6 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-800">{title}</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">{children}</div>
        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
          <button onClick={onClose} disabled={saving} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100">Cancel</button>
          <button onClick={onSave} disabled={saving} className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} {saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function getStatusBadge(status: string) {
  const colors: Record<string, string> = {
    present: 'bg-green-100 text-green-700', absent: 'bg-red-100 text-red-700', late: 'bg-amber-100 text-amber-700',
    pending: 'bg-slate-100 text-slate-600', approved: 'bg-blue-100 text-blue-700', paid: 'bg-green-100 text-green-700',
    cancelled: 'bg-red-100 text-red-700', collected: 'bg-purple-100 text-purple-700', waived: 'bg-green-100 text-green-700',
    draft: 'bg-slate-100 text-slate-500', calculated: 'bg-blue-100 text-blue-700',
    half_day: 'bg-yellow-100 text-yellow-700', leave: 'bg-purple-100 text-purple-700', holiday: 'bg-pink-100 text-pink-700'
  };
  return <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${colors[status] || 'bg-slate-100 text-slate-500'}`}>{status}</span>;
}

function PayrollSection({ employeeId }: { employeeId: string }) {
  const [payrolls, setPayrolls] = useState<Payroll[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      let data = await db.payroll.where('employee_id').equals(employeeId).reverse().sortBy('period_start');
      data = data.slice(0, 12);
      if (data) setPayrolls(data);
      setLoading(false);
    })();
  }, [employeeId]);

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>;

  return (
    <div className="space-y-4">
      {payrolls.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">No payroll records</div>
      ) : payrolls.map(p => (
        <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold text-slate-800">{new Date(p.period_start).toLocaleDateString()} - {new Date(p.period_end).toLocaleDateString()}</h3>
              <span className="mt-1 inline-block">{getStatusBadge(p.status)}</span>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-slate-800">${(p.net_pay || 0).toLocaleString()}</p>
              <p className="text-xs text-slate-400">Net Pay</p>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
            <div><span className="text-slate-500">Base</span><p className="font-semibold">${(p.base_salary || 0).toLocaleString()}</p></div>
            <div><span className="text-slate-500">Commission</span><p className="font-semibold text-green-600">+${(p.commission_amount || 0).toLocaleString()}</p></div>
            <div><span className="text-slate-500">Bonuses</span><p className="font-semibold text-green-600">+${(p.bonus_amount || 0).toLocaleString()}</p></div>
            <div><span className="text-slate-500">Deductions</span><p className="font-semibold text-red-600">-${(p.deduction_total || 0).toLocaleString()}</p></div>
            <div><span className="text-slate-500">Gross</span><p className="font-semibold">${(p.gross_pay || 0).toLocaleString()}</p></div>
          </div>
        </div>
      ))}
    </div>
  );
}

function PerformanceReviewsSection({ employeeId, employeeName, isAdmin }: { employeeId: string; employeeName: string; isAdmin: boolean }) {
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    review_type: 'monthly', review_date: new Date().toISOString().split('T')[0],
    review_period_start: '', review_period_end: '',
    sales_target: 0, sales_achieved: 0,
    sales_performance_rating: 5, customer_service_rating: 5,
    teamwork_rating: 5, punctuality_rating: 5,
    strengths: '', areas_for_improvement: '', reviewer_notes: ''
  });

  useEffect(() => { fetchReviews(); }, [employeeId]);

  const fetchReviews = async () => {
    const data = await db.employee_performance_reviews.where('employee_id').equals(employeeId).reverse().sortBy('review_date');
    if (data) setReviews(data);
    setLoading(false);
  };

  const handleSubmit = async () => {
    const overall = Math.round((
      (form.sales_performance_rating + form.customer_service_rating + form.teamwork_rating + form.punctuality_rating) / 4
    ) * 100) / 100;
    const achievementPct = form.sales_target > 0 ? Math.round((form.sales_achieved / form.sales_target) * 10000) / 100 : 0;
    await dbAdd('employee_performance_reviews', {
      employee_id: employeeId, review_type: form.review_type, review_date: form.review_date,
      review_period_start: form.review_period_start, review_period_end: form.review_period_end,
      sales_target: form.sales_target, sales_achieved: form.sales_achieved, achievement_pct: achievementPct,
      sales_performance_rating: form.sales_performance_rating, customer_service_rating: form.customer_service_rating,
      teamwork_rating: form.teamwork_rating, punctuality_rating: form.punctuality_rating,
      overall_rating: overall, strengths: form.strengths || null,
      areas_for_improvement: form.areas_for_improvement || null, reviewer_notes: form.reviewer_notes || null,
      status: 'submitted'
    });
    setShowModal(false);
    fetchReviews();
  };

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>;

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <p className="text-sm text-slate-500">{reviews.length} review(s)</p>
        {isAdmin && (
          <button onClick={() => setShowModal(true)} className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 text-sm">
            <Plus className="w-4 h-4" /> New Review
          </button>
        )}
      </div>
      {reviews.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">No reviews yet</div>
      ) : (
        <div className="space-y-4">
          {reviews.map(r => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-slate-800 capitalize">{r.review_type} Review</h3>
                  <p className="text-xs text-slate-400">{new Date(r.review_period_start).toLocaleDateString()} - {new Date(r.review_period_end).toLocaleDateString()}</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold text-indigo-600">{r.overall_rating || '-'}/10</p>
                  <span className="mt-1 inline-block">{getStatusBadge(r.status)}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mb-3">
                <div><span className="text-slate-500">Sales</span><p className="font-semibold">{r.sales_performance_rating || '-'}/10</p></div>
                <div><span className="text-slate-500">Service</span><p className="font-semibold">{r.customer_service_rating || '-'}/10</p></div>
                <div><span className="text-slate-500">Teamwork</span><p className="font-semibold">{r.teamwork_rating || '-'}/10</p></div>
                <div><span className="text-slate-500">Punctuality</span><p className="font-semibold">{r.punctuality_rating || '-'}/10</p></div>
              </div>
              {r.sales_target > 0 && (
                <div className="flex gap-4 text-sm text-slate-500">
                  <span>Target: <strong>${(r.sales_target || 0).toLocaleString()}</strong></span>
                  <span>Achieved: <strong>${(r.sales_achieved || 0).toLocaleString()}</strong></span>
                  <span className={r.achievement_pct >= 100 ? 'text-green-600' : r.achievement_pct >= 80 ? 'text-yellow-600' : 'text-red-500'}>
                    {r.achievement_pct || 0}%
                  </span>
                </div>
              )}
              {r.strengths && <p className="text-sm text-green-700 mt-2"><strong>Strengths:</strong> {r.strengths}</p>}
              {r.areas_for_improvement && <p className="text-sm text-amber-700 mt-1"><strong>Improve:</strong> {r.areas_for_improvement}</p>}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <Modal title="New Performance Review" onClose={() => setShowModal(false)} saving={false} onSave={handleSubmit} saveLabel="Submit Review">
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Review Type">
              <select value={form.review_type} onChange={e => setForm({...form, review_type: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                <option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option><option value="probation">Probation</option>
              </select>
            </FormField>
            <FormField label="Review Date">
              <input type="date" value={form.review_date} onChange={e => setForm({...form, review_date: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Period Start">
              <input type="date" value={form.review_period_start} onChange={e => setForm({...form, review_period_start: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Period End">
              <input type="date" value={form.review_period_end} onChange={e => setForm({...form, review_period_end: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Sales Target ($)">
              <input type="number" value={form.sales_target} onChange={e => setForm({...form, sales_target: Number(e.target.value)})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Sales Achieved ($)">
              <input type="number" value={form.sales_achieved} onChange={e => setForm({...form, sales_achieved: Number(e.target.value)})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Sales Performance (1-10)">
              <input type="number" min="1" max="10" value={form.sales_performance_rating} onChange={e => setForm({...form, sales_performance_rating: Number(e.target.value)})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Customer Service (1-10)">
              <input type="number" min="1" max="10" value={form.customer_service_rating} onChange={e => setForm({...form, customer_service_rating: Number(e.target.value)})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Teamwork (1-10)">
              <input type="number" min="1" max="10" value={form.teamwork_rating} onChange={e => setForm({...form, teamwork_rating: Number(e.target.value)})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Punctuality (1-10)">
              <input type="number" min="1" max="10" value={form.punctuality_rating} onChange={e => setForm({...form, punctuality_rating: Number(e.target.value)})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <FormField label="Strengths">
            <textarea value={form.strengths} onChange={e => setForm({...form, strengths: e.target.value})} rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Areas for Improvement">
            <textarea value={form.areas_for_improvement} onChange={e => setForm({...form, areas_for_improvement: e.target.value})} rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Reviewer Notes">
            <textarea value={form.reviewer_notes} onChange={e => setForm({...form, reviewer_notes: e.target.value})} rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </FormField>
        </Modal>
      )}
    </div>
  );
}
