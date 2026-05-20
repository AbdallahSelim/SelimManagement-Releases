import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import {
  Search, Loader2, TrendingUp, TrendingDown, BarChart3,
  Calendar, Users, DollarSign, Target, Star, Clock,
  Filter, Award, RefreshCw, AlertCircle, Zap
} from 'lucide-react';

interface Employee {
  id: string;
  full_name: string;
  employee_code: string;
  position: string;
  base_salary: number;
  store_id: string | null;
  user_id?: string | null;
  email?: string | null;
  is_active?: boolean;
}

interface Store {
  id: string;
  name_en: string;
}

interface PerformanceData {
  employee_id: string;
  full_name: string;
  employee_code?: string;
  position: string;
  store_name: string;
  store_id: string | null;
  total_sales: number;
  sales_count: number;
  target_amount: number;
  target_achievement: number;
  commission_earned: number;
}

interface PeriodOption {
  label: string;
  value: string;
  days: number;
}

const PERIODS: PeriodOption[] = [
  { label: 'Today', value: 'daily', days: 1 },
  { label: 'This Week', value: 'weekly', days: 7 },
  { label: 'This Month', value: 'monthly', days: 30 },
  { label: 'Last Month', value: 'last_month', days: 60 },
  { label: 'This Quarter', value: 'quarterly', days: 90 },
  { label: 'This Year', value: 'yearly', days: 365 },
];

export default function EmployeePerformance() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [performanceData, setPerformanceData] = useState<PerformanceData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('monthly');
  const [selectedStore, setSelectedStore] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [useCustom, setUseCustom] = useState(false);

  // Team target info
  const [teamTarget, setTeamTarget] = useState(0);
  const [totalStoreSales, setTotalStoreSales] = useState(0);

  useEffect(() => {
    fetchEmployees();
    fetchStores();
    fetchPeriods();
  }, []);

  useEffect(() => {
    fetchPerformanceData();
  }, [selectedPeriod, selectedStore, selectedEmployee, useCustom, customFrom, customTo, employees.length, stores.length, userProfile?.store_id]);

  const fetchEmployees = async () => {
    try {
      let results = await db.employees
        .filter(e => e.is_active !== false)
        .toArray();
      if (!isAdmin && userProfile?.store_id) {
        results = results.filter(e => e.store_id === userProfile.store_id);
      }
      results.sort((a: any, b: any) => (a.full_name || '').localeCompare(b.full_name || ''));
      setEmployees(results as any);
    } catch (err) { console.error(err); }
  };

  const fetchStores = async () => {
    try {
      const data = await db.stores
        .filter(s => s.is_active === true)
        .toArray();
      if (data) setStores(data as any);
    } catch (err) { console.error(err); }
  };

  const fetchPeriods = async () => {
    try {
      const data = await db.table('commission_periods')
        .toArray();
      if (data) {
        (data as any[]).sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());
        setPeriods(data);
      }
    } catch (err) { console.error(err); }
  };

  const fetchPerformanceData = async () => {
    try {
      setLoading(true);
      let startDate: string;
      let endDate: string;

      if (useCustom && customFrom && customTo) {
        startDate = customFrom;
        endDate = customTo;
      } else {
        const period = PERIODS.find(p => p.value === selectedPeriod) || PERIODS[2];
        endDate = new Date().toISOString().split('T')[0];
        const start = new Date();
        if (selectedPeriod === 'last_month') {
          const lastMonthStart = new Date(start.getFullYear(), start.getMonth() - 1, 1);
          const lastMonthEnd = new Date(start.getFullYear(), start.getMonth(), 0);
          startDate = lastMonthStart.toISOString().split('T')[0];
          endDate = lastMonthEnd.toISOString().split('T')[0];
        } else if (selectedPeriod === 'daily') {
          startDate = endDate;
        } else {
          start.setDate(start.getDate() - period.days + 1);
          startDate = start.toISOString().split('T')[0];
        }
      }

      // Get team target for overlapping periods from local Dexie
      const allPeriods: any[] = await db.table('commission_periods')
        .filter((p: any) => p.start_date <= endDate && p.end_date >= startDate)
        .toArray();

      const totalTarget = allPeriods.reduce((sum, p) => sum + Number(p.target_amount || 0), 0);
      setTeamTarget(totalTarget);

      // Determine active store IDs for filtering
      let storeIds: string[] = [];
      if (!isAdmin) {
        if (userProfile?.store_id) storeIds = [userProfile.store_id];
      } else if (selectedStore) {
        storeIds = [selectedStore];
      }

      // Fetch returns for the period from local Dexie
      const returnsData: any[] = await db.sales_returns
        .filter((r: any) => {
          if (r.deleted_at) return false;
          const d = new Date(r.created_at);
          const s = new Date(startDate + 'T00:00:00');
          const e = new Date(endDate + 'T23:59:59');
          if (d < s || d > e) return false;
          if (storeIds.length > 0 && r.store_id && !storeIds.includes(r.store_id)) return false;
          return true;
        })
        .toArray();

      const returnBySale: Record<string, number> = {};
      returnsData.forEach(r => {
        returnBySale[r.sale_id] = (returnBySale[r.sale_id] || 0) + Number(r.total_amount);
      });

      // Get completed sales in period from local Dexie (with store_id filter)
      const allSalesData: any[] = await db.sales
        .filter((s: any) => {
          if (s.deleted_at) return false;
          if (s.status !== 'completed') return false;
          const d = new Date(s.created_at);
          const start = new Date(startDate + 'T00:00:00');
          const end = new Date(endDate + 'T23:59:59');
          if (d < start || d > end) return false;
          if (storeIds.length > 0 && s.store_id && !storeIds.includes(s.store_id)) return false;
          return true;
        })
        .toArray();

      const totalStoreSalesAmt = allSalesData.reduce((sum, s) => {
        const returnAmount = returnBySale[s.id] || 0;
        return sum + Math.max(0, Number(s.total_amount) - returnAmount);
      }, 0);
      setTotalStoreSales(totalStoreSalesAmt);

      const userRoles: any[] = await db.user_roles
        .filter((u: any) => !u.deleted_at && u.is_active !== false)
        .toArray();

      const activeEmployees = employees.filter(e => e.is_active !== false);
      const normalize = (value: any) => String(value || '').trim().toLowerCase();
      const employeeById = new Map(activeEmployees.map(e => [e.id, e]));
      const employeeByUserId = new Map(
        activeEmployees
          .filter(e => e.user_id)
          .map(e => [String(e.user_id), e])
      );
      const employeeByEmail = new Map(
        activeEmployees
          .filter(e => normalize(e.email))
          .map(e => [normalize(e.email), e])
      );
      const employeeByName = new Map(
        activeEmployees
          .filter(e => normalize(e.full_name))
          .map(e => [normalize(e.full_name), e])
      );

      const userRoleById = new Map<string, any>();
      userRoles.forEach(role => {
        if (role.id) userRoleById.set(String(role.id), role);
        if (role.user_id) userRoleById.set(String(role.user_id), role);
      });

      const employeeRows = new Map<string, Employee>();
      activeEmployees.forEach(e => employeeRows.set(e.id, e));

      const resolveEmployeeForSale = (sale: any): Employee | null => {
        if (sale.employee_id && employeeById.has(sale.employee_id)) {
          return employeeById.get(sale.employee_id)!;
        }

        const role = userRoleById.get(String(sale.created_by || '')) ||
          userRoleById.get(String(sale.employee_id || ''));

        if (role) {
          const matched =
            employeeByUserId.get(String(role.user_id || '')) ||
            employeeById.get(String(role.id || '')) ||
            employeeByEmail.get(normalize(role.email)) ||
            employeeByName.get(normalize(role.full_name || role.name));

          if (matched) return matched;

          const syntheticId = `user:${role.user_id || role.id}`;
          return {
            id: syntheticId,
            full_name: role.full_name || role.name || role.email || 'Unknown User',
            employee_code: '',
            position: role.role === 'admin' ? 'manager' : 'sales_associate',
            base_salary: 0,
            store_id: role.store_id || sale.store_id || null,
            user_id: role.user_id || role.id || null,
            email: role.email || null,
            is_active: true,
          };
        }

        if (sale.employee_id && employeeByUserId.has(String(sale.employee_id))) {
          return employeeByUserId.get(String(sale.employee_id))!;
        }

        return null;
      };

      // Build per-employee sales map. Some sales only carry created_by, so resolve both user and employee links.
      const salesMap = new Map<string, { total: number; count: number }>();
      allSalesData.forEach(s => {
        const employee = resolveEmployeeForSale(s);
        if (!employee) return;
        if (!employeeRows.has(employee.id)) employeeRows.set(employee.id, employee);
        const returnAmount = returnBySale[s.id] || 0;
        const netAmount = Math.max(0, Number(s.total_amount) - returnAmount);
        if (netAmount <= 0) return;
        const current = salesMap.get(employee.id) || { total: 0, count: 0 };
        current.total += netAmount;
        current.count += 1;
        salesMap.set(employee.id, current);
      });

      let visibleEmployees = Array.from(employeeRows.values()).filter(e => e.is_active !== false);
      if (storeIds.length > 0) {
        visibleEmployees = visibleEmployees.filter(e => !e.store_id || storeIds.includes(e.store_id));
      }
      if (selectedStore) {
        visibleEmployees = visibleEmployees.filter(e => e.store_id === selectedStore);
      }
      if (selectedEmployee) {
        visibleEmployees = visibleEmployees.filter(e => e.id === selectedEmployee);
      }

      const empCount = visibleEmployees.length || 1;
      const perEmpTarget = totalTarget > 0 ? totalTarget / empCount : 0;
      const achievementPct = totalTarget > 0 ? (totalStoreSalesAmt / totalTarget) * 100 : 0;

      // Build performance data
      const data: PerformanceData[] = visibleEmployees.map(e => {
        const empSales = salesMap.get(e.id);
        const totalSales = empSales?.total || 0;
        const salesCount = empSales?.count || 0;

        return {
          employee_id: e.id,
          full_name: e.full_name,
          employee_code: e.employee_code,
          position: e.position,
          store_name: stores.find(s => s.id === e.store_id)?.name_en || '',
          store_id: e.store_id,
          total_sales: totalSales,
          sales_count: salesCount,
          target_amount: perEmpTarget,
          target_achievement: achievementPct,
          commission_earned: 0,
        };
      });

      // Get commission calculations from local Dexie
      const periodIds = allPeriods.map(p => p.id);
      let calcData: any[] = [];
      if (periodIds.length > 0) {
        calcData = await db.table('commission_calculations')
          .filter((c: any) => periodIds.includes(c.period_id) && !c.deleted_at)
          .toArray();
      }

      calcData.forEach(c => {
        const emp = data.find(d => d.employee_id === c.employee_id);
        if (emp) emp.commission_earned = Number(c.net_commission || 0);
      });

      setPerformanceData(data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const filtered = performanceData.filter(d => {
    if (search && !d.full_name.toLowerCase().includes(search.toLowerCase())) return false;
    if (selectedEmployee && d.employee_id !== selectedEmployee) return false;
    if (selectedStore && d.store_id !== selectedStore) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => b.total_sales - a.total_sales);

  const totalSales = sorted.reduce((s, d) => s + d.total_sales, 0);
  const avgSales = sorted.length > 0 ? totalSales / sorted.length : 0;
  const topEmployee = sorted[0];
  const teamAchievementPct = teamTarget > 0 ? (totalStoreSales / teamTarget) * 100 : 0;

  const getPerformanceRating = (sales: number, avg: number): { label: string; color: string; icon: any } => {
    if (!avg) return { label: 'No Data', color: 'text-slate-400', icon: Minus };
    const ratio = sales / avg;
    if (ratio >= 1.5) return { label: 'Excellent', color: 'text-green-600', icon: Zap };
    if (ratio >= 1) return { label: 'Good', color: 'text-blue-600', icon: Star };
    if (ratio >= 0.5) return { label: 'Average', color: 'text-yellow-600', icon: BarChart3 };
    return { label: 'Below Average', color: 'text-red-500', icon: TrendingDown };
  };

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <BarChart3 className="w-7 h-7 text-indigo-600" />
          Employee Performance
        </h1>
        <p className="text-slate-500 text-sm mt-1">Track and evaluate employee sales performance across periods</p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input type="text" placeholder="Search employee..." value={search} onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
          </div>
          <select value={selectedEmployee} onChange={e => setSelectedEmployee(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
            <option value="">All Employees</option>
            {employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
          <select value={selectedStore} onChange={e => setSelectedStore(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
            <option value="">All Stores</option>
            {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
          </select>
          <div className="h-6 w-px bg-slate-200"></div>
          {PERIODS.map(p => (
            <button key={p.value} onClick={() => { setUseCustom(false); setSelectedPeriod(p.value); }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                !useCustom && selectedPeriod === p.value
                  ? 'bg-indigo-100 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}>
              {p.label}
            </button>
          ))}
          <button onClick={() => setUseCustom(!useCustom)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
              useCustom ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'
            }`}>
            <Calendar className="w-4 h-4 inline mr-1" />
            Custom
          </button>
        </div>
        {useCustom && (
          <div className="flex gap-3 mt-3 items-center">
            <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
            <span className="text-slate-400">to</span>
            <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
            <button onClick={fetchPerformanceData}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700">
              Apply
            </button>
          </div>
        )}
      </div>

      {/* Team Target Summary */}
      <div className="bg-gradient-to-r from-indigo-500 to-purple-600 rounded-2xl p-5 text-white">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <div className="text-indigo-100 text-sm">Total Store Sales</div>
            <div className="text-2xl font-bold mt-1">${totalStoreSales.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-indigo-100 text-sm">Team Target</div>
            <div className="text-2xl font-bold mt-1">${teamTarget.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-indigo-100 text-sm">Achievement</div>
            <div className={`text-2xl font-bold mt-1 ${teamAchievementPct >= 100 ? 'text-green-300' : teamAchievementPct >= 80 ? 'text-yellow-300' : 'text-red-300'}`}>
              {teamAchievementPct.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-indigo-100 text-sm">Active Employees</div>
            <div className="text-2xl font-bold mt-1">{employees.filter(e => e.is_active !== false).length}</div>
          </div>
        </div>
        {/* Progress bar */}
        <div className="mt-3 bg-white/20 rounded-full h-2.5">
          <div className={`h-2.5 rounded-full transition-all ${
            teamAchievementPct >= 100 ? 'bg-green-400' :
            teamAchievementPct >= 80 ? 'bg-yellow-400' : 'bg-red-400'
          }`} style={{ width: `${Math.min(teamAchievementPct, 100)}%` }} />
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Total Employee Sales</div>
          <div className="text-2xl font-bold text-slate-700 mt-1">${totalSales.toLocaleString()}</div>
          <div className="text-xs text-slate-400 mt-1">{sorted.reduce((s, d) => s + d.sales_count, 0)} transactions</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Average per Employee</div>
          <div className="text-2xl font-bold text-slate-700 mt-1">${avgSales.toLocaleString()}</div>
          <div className="text-xs text-slate-400 mt-1">{sorted.length} employee(s)</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Top Performer</div>
          <div className="text-lg font-bold text-slate-700 mt-1 truncate">{topEmployee?.full_name || '-'}</div>
          <div className="text-xs text-green-600 mt-1">${(topEmployee?.total_sales || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">Target per Employee</div>
          <div className="text-2xl font-bold text-slate-700 mt-1">
            ${teamTarget > 0 && employees.filter(e => e.is_active !== false).length > 0
              ? (teamTarget / Math.max(sorted.length || employees.filter(e => e.is_active !== false).length, 1)).toLocaleString()
              : '0'}
          </div>
        </div>
      </div>

      {/* Performance Table */}
      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Rank</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Employee</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Position</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Store</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Total Sales</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Sales Count</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Target Share</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Team Ach.%</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Rating</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Performance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.length === 0 ? (
                  <tr><td colSpan={10} className="text-center py-12 text-slate-400">No performance data available</td></tr>
                ) : sorted.map((d, i) => {
                  const rating = getPerformanceRating(d.total_sales, avgSales);
                  const RatingIcon = rating.icon;
                  return (
                    <tr key={d.employee_id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                          i === 0 ? 'bg-yellow-100 text-yellow-700' :
                          i === 1 ? 'bg-slate-100 text-slate-600' :
                          i === 2 ? 'bg-orange-100 text-orange-700' :
                          'text-slate-400'
                        }`}>
                          {i + 1}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{d.full_name}</div>
                        <div className="text-xs text-slate-400">{d.employee_code}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          d.position === 'manager' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          {d.position === 'manager' ? 'Manager' : 'Sales Associate'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600">{d.store_name || '-'}</td>
                      <td className="px-4 py-3 text-right font-semibold text-green-700">${d.total_sales.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{d.sales_count}</td>
                      <td className="px-4 py-3 text-right text-slate-600">${d.target_amount.toLocaleString()}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`font-semibold ${
                          teamAchievementPct >= 100 ? 'text-green-600' :
                          teamAchievementPct >= 80 ? 'text-yellow-600' : 'text-red-500'
                        }`}>
                          {teamAchievementPct.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <RatingIcon className={`w-5 h-5 inline-block ${rating.color}`} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-slate-100 rounded-full h-2">
                            <div className={`h-2 rounded-full transition-all ${
                              d.total_sales >= avgSales * 1.5 ? 'bg-green-500' :
                              d.total_sales >= avgSales ? 'bg-blue-500' :
                              d.total_sales >= avgSales * 0.5 ? 'bg-yellow-500' : 'bg-red-500'
                            }`}
                              style={{ width: `${avgSales > 0 ? Math.min((d.total_sales / avgSales) * 100, 100) : 0}%` }}>
                            </div>
                          </div>
                          <span className={`text-xs font-medium ${rating.color}`}>
                            {avgSales > 0 ? Math.round((d.total_sales / avgSales) * 100) : 0}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Minus(props: any) { return <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="5" y1="12" x2="19" y2="12"/></svg>; }
