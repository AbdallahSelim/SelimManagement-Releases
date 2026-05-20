import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { 
  LayoutDashboard, 
  ShoppingCart, 
  Users, 
  CreditCard, 
  DollarSign,
  Clock,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  Package,
  Receipt,
  Target
} from 'lucide-react';

interface DashboardStats {
  todaySales: number;
  todayTransactions: number;
  cashOnHand: number;
  installmentCollected: number;
  pendingInstallments: number;
  totalCustomers: number;
}

export default function EmployeeDashboard() {
  const { userProfile } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    todaySales: 0,
    todayTransactions: 0,
    cashOnHand: 0,
    installmentCollected: 0,
    pendingInstallments: 0,
    totalCustomers: 0,
  });
  const [loading, setLoading] = useState(true);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [upcomingInstallments, setUpcomingInstallments] = useState<any[]>([]);
  const [targetProgress, setTargetProgress] = useState<{ periodName: string; targetAmount: number; achievedAmount: number; achievementPct: number } | null>(null);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      
      const today = new Date().toISOString().split('T')[0];
      let todaySales = 0;
      let todayTransactions = 0;
      let installmentCollected = 0;
      let pendingInstallments = 0;
      let totalCustomers = 0;
      let cashOnHand = 0;

      const isStoreRestricted = userProfile?.role !== 'admin' && userProfile?.store_id;

      // Get today's sales
      try {
        let filtered = db.sales
          .filter(item => item.created_at >= `${today}T00:00:00` && item.created_at < `${today}T23:59:59`);
        if (isStoreRestricted) filtered = filtered.filter(item => item.store_id === userProfile?.store_id);
        const salesData = await filtered.toArray();
        todaySales = salesData?.reduce((sum, sale) => sum + (sale.total_amount || 0), 0) || 0;
        todayTransactions = salesData?.length || 0;
      } catch (e) {
        console.error('Error fetching today sales:', e);
      }

      // Get installment payments collected today
      try {
        let filtered = db.installment_payments
          .filter(item => item.payment_date === today);
        // Note: installment_payments have store_id; filter if store-restricted
        if (isStoreRestricted) filtered = filtered.filter(item => item.store_id === userProfile?.store_id);
        const installmentPayments = await filtered.toArray();
        installmentCollected = installmentPayments?.reduce((sum, p) => sum + (p.amount || 0), 0) || 0;
      } catch (e) {
        console.error('Error fetching installment payments:', e);
      }

      // Get pending installments count
      try {
        let filtered = db.installments
          .filter(item => ['pending', 'partial'].includes(item.status));
        if (isStoreRestricted) filtered = filtered.filter(item => item.store_id === userProfile?.store_id);
        const pendingData = await filtered.toArray();
        pendingInstallments = pendingData?.length || 0;
      } catch (e) {
        console.error('Error fetching pending installments:', e);
      }

      // Get total customers
      try {
        let filtered = db.customers.filter(item => true);
        if (isStoreRestricted) filtered = filtered.filter(item => item.store_id === userProfile?.store_id);
        const customerData = await filtered.toArray();
        totalCustomers = customerData.length || 0;
      } catch (e) {
        console.error('Error fetching customer count:', e);
      }

      // Get cash on hand from today's cash sales
      try {
        let filtered = db.sales
          .filter(item => item.created_at >= `${today}T00:00:00` && item.created_at < `${today}T23:59:59` && item.payment_method === 'cash');
        if (isStoreRestricted) filtered = filtered.filter(item => item.store_id === userProfile?.store_id);
        const cashSales = await filtered.toArray();
        cashOnHand = cashSales?.reduce((sum, sale) => sum + (sale.total_amount || 0), 0) || 0;
      } catch (e) {
        console.error('Error fetching cash sales:', e);
      }

      setStats({
        todaySales,
        todayTransactions,
        cashOnHand,
        installmentCollected,
        pendingInstallments,
        totalCustomers,
      });

      // Fetch recent sales
      try {
        let filtered = db.sales.filter(item => true);
        if (isStoreRestricted) filtered = filtered.filter(item => item.store_id === userProfile?.store_id);
        let recent = await filtered.toArray();
        recent.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        recent = recent.slice(0, 5);
        setRecentSales(recent || []);
      } catch (e) {
        console.error('Error fetching recent sales:', e);
      }

      // Fetch upcoming installments (next 7 days)
      try {
        const nextWeek = new Date();
        nextWeek.setDate(nextWeek.getDate() + 7);
        let filtered = db.installments
          .filter(item => ['pending', 'partial'].includes(item.status) && item.next_due_date >= today && item.next_due_date <= nextWeek.toISOString().split('T')[0]);
        if (isStoreRestricted) filtered = filtered.filter(item => item.store_id === userProfile?.store_id);
        let upcoming = await filtered.toArray();
        upcoming.sort((a, b) => new Date(a.next_due_date).getTime() - new Date(b.next_due_date).getTime());
        upcoming = upcoming.slice(0, 5);
        setUpcomingInstallments(upcoming || []);
      } catch (e) {
        console.error('Error fetching upcoming installments:', e);
      }

      // Fetch active sales target progress
      try {
        let periods = await db.commission_periods
          .filter(item => item.is_active === true)
          .toArray();
        periods.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());
        periods = periods.slice(0, 1);

        if (periods && periods.length > 0) {
          const period = periods[0];
          const periodStart = period.start_date;
          const periodEnd = period.end_date;

          let salesFiltered = db.sales
            .filter(item => item.created_at >= `${periodStart}T00:00:00` && item.created_at <= `${periodEnd}T23:59:59` && item.status === 'completed');
          if (isStoreRestricted) {
            salesFiltered = salesFiltered.filter(item => item.store_id === userProfile?.store_id);
          }
          const periodSales = await salesFiltered.toArray();
          let periodTotal = periodSales?.reduce((sum, s) => sum + (s.total_amount || 0), 0) || 0;

          let returnsFiltered = db.sales_returns
            .filter(item => item.created_at >= `${periodStart}T00:00:00` && item.created_at <= `${periodEnd}T23:59:59`);
          if (isStoreRestricted) {
            returnsFiltered = returnsFiltered.filter(item => item.store_id === userProfile?.store_id);
          }
          const periodReturns = await returnsFiltered.toArray();
          periodTotal = Math.max(0, periodTotal - (periodReturns?.reduce((sum, r) => sum + (r.total_amount || 0), 0) || 0));

          const targetAmount = period.target_amount || 0;
          const achievementPct = targetAmount > 0 ? Math.round((periodTotal / targetAmount) * 10000) / 100 : 0;

          setTargetProgress({
            periodName: period.name,
            targetAmount,
            achievedAmount: periodTotal,
            achievementPct: Math.min(achievementPct, 999)
          });
        }
      } catch (e) {
        console.error('Error fetching target progress:', e);
      }

    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
    
    // Refresh every 60 seconds
    const interval = setInterval(fetchDashboardData, 60000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
            <div className="p-2 bg-indigo-100 rounded-xl">
              <LayoutDashboard className="w-6 h-6 text-indigo-600" />
            </div>
            Welcome back, {userProfile?.full_name || userProfile?.name || 'Employee'}!
          </h1>
          <p className="text-gray-500 mt-1">
            {new Date().toLocaleDateString('en-US', { 
              weekday: 'long', 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Clock className="w-4 h-4" />
          <span>{new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Today's Sales */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-green-100 rounded-xl">
              <TrendingUp className="w-6 h-6 text-green-600" />
            </div>
            <span className="text-xs font-medium text-green-600 bg-green-100 px-2 py-1 rounded-full">
              Today
            </span>
          </div>
          <p className="text-3xl font-bold text-gray-900">NAD {stats.todaySales.toFixed(2)}</p>
          <p className="text-sm text-gray-500 mt-1">Today's Sales</p>
          <p className="text-xs text-gray-400 mt-2">{stats.todayTransactions} transactions</p>
        </div>

        {/* Cash on Hand */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-blue-100 rounded-xl">
              <DollarSign className="w-6 h-6 text-blue-600" />
            </div>
            <span className="text-xs font-medium text-blue-600 bg-blue-100 px-2 py-1 rounded-full">
              Cash
            </span>
          </div>
          <p className="text-3xl font-bold text-gray-900">NAD {stats.cashOnHand.toFixed(2)}</p>
          <p className="text-sm text-gray-500 mt-1">Cash on Hand</p>
          <p className="text-xs text-gray-400 mt-2">Today's cash sales</p>
        </div>

        {/* Installment Collected */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-purple-100 rounded-xl">
              <CreditCard className="w-6 h-6 text-purple-600" />
            </div>
            <span className="text-xs font-medium text-purple-600 bg-purple-100 px-2 py-1 rounded-full">
              Collected
            </span>
          </div>
          <p className="text-3xl font-bold text-gray-900">NAD {stats.installmentCollected.toFixed(2)}</p>
          <p className="text-sm text-gray-500 mt-1">Installments Collected</p>
          <p className="text-xs text-gray-400 mt-2">Today's collection</p>
        </div>

        {/* Pending Installments */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="p-3 bg-amber-100 rounded-xl">
              <Clock className="w-6 h-6 text-amber-600" />
            </div>
            <span className="text-xs font-medium text-amber-600 bg-amber-100 px-2 py-1 rounded-full">
              Pending
            </span>
          </div>
          <p className="text-3xl font-bold text-gray-900">{stats.pendingInstallments}</p>
          <p className="text-sm text-gray-500 mt-1">Active Installments</p>
          <p className="text-xs text-gray-400 mt-2">{stats.totalCustomers} total customers</p>
        </div>
      </div>

      {/* Target Progress Card */}
      {targetProgress && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:shadow-md transition-shadow">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-indigo-100 rounded-xl">
                <Target className="w-6 h-6 text-indigo-600" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Sales Target</h2>
                <p className="text-sm text-gray-500">{targetProgress.periodName}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-gray-900">{targetProgress.achievementPct.toFixed(1)}%</p>
              <p className="text-xs text-gray-500">achieved</p>
            </div>
          </div>

          <div className="w-full bg-gray-100 rounded-full h-4 mb-3 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-1000 ease-out ${
                targetProgress.achievementPct >= 100
                  ? 'bg-emerald-500'
                  : targetProgress.achievementPct >= 80
                  ? 'bg-blue-500'
                  : 'bg-amber-500'
              }`}
              style={{ width: `${Math.min(targetProgress.achievementPct, 100)}%` }}
            />
          </div>

          <div className="flex justify-between text-sm">
            <div>
              <p className="text-gray-500">Achieved</p>
              <p className="font-semibold text-gray-900">NAD {targetProgress.achievedAmount.toFixed(2)}</p>
            </div>
            <div className="text-right">
              <p className="text-gray-500">Target</p>
              <p className="font-semibold text-gray-900">NAD {targetProgress.targetAmount.toFixed(2)}</p>
            </div>
          </div>
        </div>
      )}

      {/* Quick Actions & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Sales */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Receipt className="w-5 h-5 text-gray-500" />
              Recent Sales
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {recentSales.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <ShoppingCart className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                <p>No sales today</p>
              </div>
            ) : (
              recentSales.map((sale) => (
                <div key={sale.id} className="p-4 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
                        <ShoppingCart className="w-5 h-5 text-green-600" />
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">
                          {sale.customer_name || 'Walk-in Customer'}
                        </p>
                        <p className="text-sm text-gray-500">
                          {new Date(sale.created_at).toLocaleTimeString('en-US', { 
                            hour: '2-digit', 
                            minute: '2-digit' 
                          })}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-gray-900">NAD {sale.total_amount?.toFixed(2) || '0.00'}</p>
                      <p className="text-xs text-gray-500">{sale.payment_method || 'cash'}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Upcoming Installments */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-gray-500" />
              Upcoming Installments
            </h2>
            <p className="text-sm text-gray-500">Next 7 days</p>
          </div>
          <div className="divide-y divide-slate-100">
            {upcomingInstallments.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <CreditCard className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                <p>No upcoming installments</p>
              </div>
            ) : (
              upcomingInstallments.map((installment) => (
                <div key={installment.id} className="p-4 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center">
                        <Users className="w-5 h-5 text-purple-600" />
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">
                          {installment.customer_name || 'Unknown'}
                        </p>
                        <p className="text-sm text-gray-500">
                          {installment.customer_name || 'No name'}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-gray-900">NAD {installment.installment_amount?.toFixed(2) || '0.00'}</p>
                      <p className="text-xs text-purple-600">
                        {installment.next_due_date ? new Date(installment.next_due_date).toLocaleDateString() : 'Not set'}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Links */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <a href="/sales" className="flex flex-col items-center p-4 bg-green-50 rounded-xl hover:bg-green-100 transition-colors">
            <ShoppingCart className="w-8 h-8 text-green-600 mb-2" />
            <span className="font-medium text-gray-900">New Sale</span>
          </a>
          <a href="/customers" className="flex flex-col items-center p-4 bg-blue-50 rounded-xl hover:bg-blue-100 transition-colors">
            <Users className="w-8 h-8 text-blue-600 mb-2" />
            <span className="font-medium text-gray-900">Customers</span>
          </a>
          <a href="/installments" className="flex flex-col items-center p-4 bg-purple-50 rounded-xl hover:bg-purple-100 transition-colors">
            <CreditCard className="w-8 h-8 text-purple-600 mb-2" />
            <span className="font-medium text-gray-900">Installments</span>
          </a>
          <a href="/products" className="flex flex-col items-center p-4 bg-orange-50 rounded-xl hover:bg-orange-100 transition-colors">
            <Package className="w-8 h-8 text-orange-600 mb-2" />
            <span className="font-medium text-gray-900">Products</span>
          </a>
        </div>
      </div>
    </div>
  );
}
