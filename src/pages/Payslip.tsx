import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import {
  ArrowLeft, Printer, Download, Loader2, DollarSign, Gift,
  MinusCircle, Percent, FileText, Check, Building2, User,
  Calendar, Hash, TrendingUp, BadgePercent
} from 'lucide-react';

interface PayrollRecord {
  id: string; employee_id: string;
  period_start: string; period_end: string;
  base_salary: number; commission_amount: number;
  bonus_amount: number; overtime_amount: number;
  gross_pay: number; deduction_total: number;
  tax_deduction: number; net_pay: number;
  status: string; payment_date: string; payment_method: string;
  notes: string;
}

interface Employee {
  id: string; full_name: string; employee_code: string;
  position: string; position_id: string; base_salary: number;
  store_id: string; bank_name: string; bank_account_number: string;
  national_id: string; contract_type: string; hire_date: string;
}

interface Store { id: string; name_en: string; }
interface Position { id: string; name_en: string; }

export default function Payslip() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { userProfile } = useAuth();

  const [payroll, setPayroll] = useState<PayrollRecord | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [loading, setLoading] = useState(true);

  const [bonuses, setBonuses] = useState<any[]>([]);
  const [deductions, setDeductions] = useState<any[]>([]);

  useEffect(() => {
    if (id) fetchData();
  }, [id]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const payData = await db.payroll.get(id);
      if (!payData) return;
      setPayroll(payData);

      const empData = await db.employees.get(payData.employee_id);
      if (empData) {
        setEmployee(empData);
        const storeData = await db.stores.get(empData.store_id);
        if (storeData) setStore({ id: storeData.id, name_en: storeData.name_en });
        if (empData.position_id) {
          const posData = await db.employee_positions.get(empData.position_id);
          if (posData) setPosition({ id: posData.id, name_en: posData.name_en });
        }
      }

      // Fetch bonuses for this period
      const bonusData = await db.employee_bonuses
        .where('employee_id')
        .equals(payData.employee_id)
        .filter(b => b.approval_status === 'approved' && b.bonus_date >= payData.period_start && b.bonus_date <= payData.period_end)
        .toArray();
      if (bonusData) setBonuses(bonusData);

      // Fetch deductions for this period
      const dedData = await db.employee_deductions
        .where('employee_id')
        .equals(payData.employee_id)
        .filter(d => d.approval_status === 'approved' && d.deduction_date >= payData.period_start && d.deduction_date <= payData.period_end)
        .toArray();
      if (dedData) setDeductions(dedData);

    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const handlePrint = () => window.print();

  const formatCurrency = (n: number) => `NAD ${(n || 0).toLocaleString()}`;

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>;
  }

  if (!payroll || !employee) {
    return <div className="p-6 text-center text-slate-500">Payslip not found</div>;
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* Actions */}
      <div className="flex items-center justify-between mb-6 no-print">
        <button onClick={() => navigate(-1)} className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-slate-100 text-slate-600">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="flex gap-2">
          <button onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 shadow-lg shadow-indigo-500/25">
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {/* Payslip */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden" id="payslip">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-purple-600 p-6 text-white text-center">
          <h1 className="text-2xl font-bold">PAYSLIP</h1>
          <p className="text-indigo-200 text-sm mt-1">
            {new Date(payroll.period_start).toLocaleDateString()} - {new Date(payroll.period_end).toLocaleDateString()}
          </p>
          <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 bg-white/20 rounded-full text-sm">
            <span>Status:</span>
            <span className="font-semibold uppercase">{payroll.status}</span>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Employee Info */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-3 bg-slate-50 rounded-xl">
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <User className="w-3.5 h-3.5" /> Employee
              </div>
              <p className="font-semibold text-slate-800">{employee.full_name}</p>
              <p className="text-xs text-slate-500">{employee.employee_code}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <Briefcase className="w-3.5 h-3.5" /> Position
              </div>
              <p className="font-semibold text-slate-800">{position?.name_en || employee.position || '-'}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <Building2 className="w-3.5 h-3.5" /> Store
              </div>
              <p className="font-semibold text-slate-800">{store?.name_en || '-'}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <Hash className="w-3.5 h-3.5" /> National ID
              </div>
              <p className="font-semibold text-slate-800">{employee.national_id || '-'}</p>
            </div>
          </div>

          {/* Earnings */}
          <div>
            <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-green-600" /> Earnings
            </h3>
            <div className="bg-green-50 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-green-100">
                  <Row label="Base Salary" amount={payroll.base_salary} />
                  {payroll.commission_amount > 0 && <Row label="Commission" amount={payroll.commission_amount} />}
                  {payroll.bonus_amount > 0 && <Row label="Bonuses" amount={payroll.bonus_amount} />}
                  {payroll.overtime_amount > 0 && <Row label="Overtime" amount={payroll.overtime_amount} />}
                </tbody>
                <tfoot>
                  <tr className="bg-green-100 font-bold">
                    <td className="px-4 py-3 text-green-800">Gross Pay</td>
                    <td className="px-4 py-3 text-right text-green-800">{formatCurrency(payroll.gross_pay)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Bonus Details */}
            {bonuses.length > 0 && (
              <div className="mt-3">
                <p className="text-xs text-slate-500 font-medium mb-2">Bonus Breakdown:</p>
                {bonuses.map(b => (
                  <div key={b.id} className="flex items-center justify-between text-xs text-slate-600 px-3 py-1">
                    <span className="capitalize">{b.bonus_type.replace(/_/g, ' ')} {b.reason ? `- ${b.reason}` : ''}</span>
                    <span className="text-green-600 font-medium">+{formatCurrency(b.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Deductions */}
          <div>
            <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
              <MinusCircle className="w-4 h-4 text-red-600" /> Deductions
            </h3>
            <div className="bg-red-50 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-red-100">
                  {payroll.deduction_total > 0 && <Row label="Total Deductions" amount={-payroll.deduction_total} />}
                  {payroll.tax_deduction > 0 && <Row label="Tax" amount={-payroll.tax_deduction} />}
                  {payroll.deduction_total === 0 && payroll.tax_deduction === 0 && (
                    <tr><td colSpan={2} className="px-4 py-3 text-slate-400 text-center">No deductions</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Deduction Details */}
            {deductions.length > 0 && (
              <div className="mt-3">
                <p className="text-xs text-slate-500 font-medium mb-2">Deduction Breakdown:</p>
                {deductions.map(d => (
                  <div key={d.id} className="flex items-center justify-between text-xs text-slate-600 px-3 py-1">
                    <span className="capitalize">{d.deduction_type.replace(/_/g, ' ')} {d.reason ? `- ${d.reason}` : ''}</span>
                    <span className="text-red-600 font-medium">-{formatCurrency(d.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Net Pay */}
          <div className="bg-gradient-to-r from-indigo-500 to-purple-600 rounded-xl p-5 text-white text-center">
            <p className="text-indigo-200 text-sm">Net Pay</p>
            <p className="text-3xl font-bold mt-1">{formatCurrency(payroll.net_pay)}</p>
            <p className="text-indigo-200 text-xs mt-1">
              {payroll.payment_date ? `Paid on ${new Date(payroll.payment_date).toLocaleDateString()}` : 'Not yet paid'}
            </p>
          </div>

          {/* Payment Info */}
          {employee.bank_name && (
            <div className="flex items-center justify-center gap-4 text-xs text-slate-500">
              <span>Bank: {employee.bank_name}</span>
              <span>Account: {employee.bank_account_number || '-'}</span>
            </div>
          )}

          {payroll.notes && (
            <div className="p-3 bg-slate-50 rounded-xl text-sm text-slate-600">
              <span className="font-medium">Notes:</span> {payroll.notes}
            </div>
          )}

          {/* Footer */}
          <div className="text-center text-xs text-slate-400 border-t border-slate-100 pt-4">
            <p>This is a computer-generated document. No signature required.</p>
            <p>ERP System - Payslip #{payroll.id.slice(0, 8)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, amount }: { label: string; amount: number }) {
  const isPositive = amount >= 0;
  return (
    <tr className="hover:bg-black/5">
      <td className="px-4 py-3 text-slate-700">{label}</td>
      <td className={`px-4 py-3 text-right font-semibold ${isPositive ? 'text-green-700' : 'text-red-600'}`}>
        {isPositive ? '' : '-'} NAD {Math.abs(amount).toLocaleString()}
      </td>
    </tr>
  );
}

function Briefcase(props: any) {
  return <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>;
}
