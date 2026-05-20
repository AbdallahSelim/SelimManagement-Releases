import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { DollarSign, Package, Clock, AlertTriangle, TrendingUp, Loader2, Receipt, ArrowUpRight, ArrowDownRight, ShoppingBag, Users, Eye, Edit2, Trash2, Target } from 'lucide-react';

interface DashboardStats {
  totalSalesToday: number;
  totalProducts: number;
  totalRegisteredProducts: number;
  pendingInstallments: number;
  lowStockCount: number;
  totalRevenue: number;
  newCustomers: number;
  totalCustomers: number;
}

interface SalesData {
  date: string;
  total: number;
}

interface RecentTransaction {
  id: string;
  customer_name: string;
  total_amount: number;
  date: string;
  status: string;
}

interface TopProduct {
  id: string;
  name: string;
  total_sold: number;
  category: string;
}

interface LowStockProduct {
  id: string;
  name: string;
  stock_quantity: number;
  category: string;
}

interface TargetProgress {
  periodName: string;
  targetAmount: number;
  achievedAmount: number;
  achievementPct: number;
}

export default function Dashboard() {
  const { userProfile } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [stats, setStats] = useState<DashboardStats>({
    totalSalesToday: 0,
    totalProducts: 0,
    totalRegisteredProducts: 0,
    pendingInstallments: 0,
    lowStockCount: 0,
    totalRevenue: 0,
    newCustomers: 0,
    totalCustomers: 0
  });
  const [salesData, setSalesData] = useState<SalesData[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<LowStockProduct[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<RecentTransaction[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [targetProgress, setTargetProgress] = useState<TargetProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  const fetchDashboardData = async () => {
      if (!userProfile) return;

      const isStoreRestricted = userProfile.role !== 'admin' && userProfile.store_id;
      const storeId = userProfile.store_id;
      const storeFilter = (row: any) => !isStoreRestricted || row.store_id === storeId;

    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayISO = today.toISOString();

      let totalSalesToday = 0;
      let totalRevenue = 0;
      let newCustomers = 0;
      let totalProducts = 0;
      let totalRegisteredProducts = 0;
      let pendingInstallments = 0;
      let lowStockCount = 0;
      let totalCustomers = 0;

      // Fetch today's sales
      try {
        const todaySales = (await db.sales
          .filter((s: any) => !s.deleted_at && s.created_at >= todayISO && storeFilter(s))
          .toArray()) as any[];
        totalSalesToday = todaySales.reduce((sum, sale) => sum + (sale.total_amount || 0), 0);

        const todayReturns = (await db.sales_returns
          .filter((r: any) => !r.deleted_at && r.created_at >= todayISO && storeFilter(r))
          .toArray()) as any[];
        const todayReturnsTotal = todayReturns.reduce((sum, r) => sum + (r.total_amount || 0), 0);
        totalSalesToday = Math.max(0, totalSalesToday - todayReturnsTotal);
      } catch (e) {
        console.error('Error fetching today sales:', e);
      }

      // Fetch total revenue (all time)
      try {
        const allSales = (await db.sales
          .filter((s: any) => !s.deleted_at && storeFilter(s))
          .toArray()) as any[];
        totalRevenue = allSales.reduce((sum, sale) => sum + (sale.total_amount || 0), 0);

        const allReturns = (await db.sales_returns
          .filter((r: any) => !r.deleted_at && storeFilter(r))
          .toArray()) as any[];
        const allReturnsTotal = allReturns.reduce((sum, r) => sum + (r.total_amount || 0), 0);
        totalRevenue = Math.max(0, totalRevenue - allReturnsTotal);
      } catch (e) {
        console.error('Error fetching revenue:', e);
      }

      // Fetch total customers count
      try {
        const allCustomers = await db.customers
          .filter((c: any) => !c.deleted_at)
          .toArray();
        totalCustomers = allCustomers.length;
      } catch (e) {
        console.error('Error fetching customer count:', e);
      }

      // Fetch new customers (this month)
      try {
        const monthStart = new Date();
        monthStart.setDate(1);
        monthStart.setHours(0, 0, 0, 0);
        const newCusts = await db.customers
          .filter((c: any) => !c.deleted_at && c.created_at >= monthStart.toISOString())
          .toArray();
        newCustomers = newCusts.length;
      } catch (e) {
        console.error('Error fetching new customers:', e);
      }

      // Get total registered products
      try {
        const allProducts = await db.products
          .filter((p: any) => !p.deleted_at)
          .toArray();
        totalRegisteredProducts = allProducts.length;
      } catch (e) {
        console.error('Error fetching total products:', e);
      }

      // Get active products
      try {
        if (isStoreRestricted) {
          const stockData = await db.product_stock
            .filter((s: any) => s.store_id === storeId && !s.deleted_at)
            .toArray();
          const productIds = new Set(stockData.map((s: any) => s.product_id));
          const activeProds = await db.products
            .filter((p: any) => productIds.has(p.id) && p.is_active === true && !p.deleted_at)
            .toArray();
          totalProducts = activeProds.length;
        } else {
          const activeProds = await db.products
            .filter((p: any) => p.is_active === true && !p.deleted_at)
            .toArray();
          totalProducts = activeProds.length;
        }
      } catch (e) {
        console.error('Error fetching active products:', e);
      }

      // Fetch low stock products
      try {
        const stockData = await db.product_stock
          .filter((s: any) => !s.deleted_at && (isStoreRestricted ? s.store_id === storeId : true))
          .toArray();
        const products = await db.products
          .filter((p: any) => !p.deleted_at)
          .toArray();
        const productMap = new Map(products.map((p: any) => [p.id, p]));

        if (stockData.length > 0) {
          const lowStockItems = stockData.filter((item: any) => {
            const product = productMap.get(item.product_id);
            const threshold = product?.min_stock_alert || 5;
            return item.stock_quantity > 0 && item.stock_quantity <= threshold;
          });
          lowStockCount = lowStockItems.length;
          const uniqueLowStock = Array.from(
            new Map(lowStockItems.map((item: any) => {
              const product = productMap.get(item.product_id);
              return [item.product_id, {
                id: item.product_id,
                name: product?.name || 'Unknown',
                stock_quantity: item.stock_quantity,
                category: product?.category || 'Uncategorized'
              }];
            })).values()
          ).slice(0, 10);
          setLowStockProducts(uniqueLowStock);
        }
      } catch (e) {
        console.error('Error fetching low stock:', e);
      }

      // Fetch pending installments count
      try {
        const installments = await db.installments
          .filter((i: any) => !i.deleted_at && ['pending', 'partial', 'overdue'].includes(i.status) && storeFilter(i))
          .toArray();
        pendingInstallments = installments.length;
      } catch (e) {
        console.error('Error fetching installments:', e);
      }

      // Update stats after all queries
      setStats({
        totalSalesToday,
        totalProducts,
        totalRegisteredProducts,
        pendingInstallments,
        lowStockCount,
        totalRevenue,
        newCustomers,
        totalCustomers
      });

      // Fetch recent transactions (last 10)
      try {
        const transactions = await db.sales
          .filter((s: any) => !s.deleted_at && storeFilter(s))
          .reverse()
          .sortBy('created_at');
        transactions.reverse();
        setRecentTransactions(transactions.slice(0, 10).map((t: any) => ({
          id: t.id,
          customer_name: t.customer_name,
          total_amount: t.total_amount,
          date: t.created_at,
          status: t.status
        })));
      } catch (e) {
        console.error('Error fetching transactions:', e);
      }

      // Fetch active sales target progress
      try {
        const periods = await db.commission_periods
          .filter((p: any) => p.is_active === true && !p.deleted_at)
          .reverse()
          .sortBy('start_date');
        periods.reverse();

        if (periods && periods.length > 0) {
          const period = periods[0];
          const periodStart = period.start_date;
          const periodEnd = period.end_date;

          const periodSales = await db.sales
            .filter((s: any) => {
              if (s.deleted_at) return false;
              if (s.status !== 'completed') return false;
              if (!storeFilter(s)) return false;
              const d = new Date(s.created_at);
              const start = new Date(`${periodStart}T00:00:00`);
              const end = new Date(`${periodEnd}T23:59:59`);
              return d >= start && d <= end;
            })
            .toArray();
          let periodTotal = periodSales.reduce((sum: number, s: any) => sum + (s.total_amount || 0), 0);

          const periodReturns = await db.sales_returns
            .filter((r: any) => {
              if (r.deleted_at) return false;
              if (!storeFilter(r)) return false;
              const d = new Date(r.created_at);
              const start = new Date(`${periodStart}T00:00:00`);
              const end = new Date(`${periodEnd}T23:59:59`);
              return d >= start && d <= end;
            })
            .toArray();
          const returnsTotal = periodReturns.reduce((sum: number, r: any) => sum + (r.total_amount || 0), 0);
          periodTotal = Math.max(0, periodTotal - returnsTotal);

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

      // Week calculations
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const sevenDaysAgoISO = sevenDaysAgo.toISOString();

      // Fetch top selling products (last 7 days)
      try {
        const salesItems = await db.sale_items
          .filter((si: any) => !si.deleted_at && si.created_at >= sevenDaysAgoISO && storeFilter(si))
          .toArray();

        if (salesItems.length > 0) {
          const productSales: Record<string, { name: string; total_sold: number; category: string }> = {};
          salesItems.forEach((item: any) => {
            if (productSales[item.product_id]) {
              productSales[item.product_id].total_sold += item.quantity || 0;
            } else {
              productSales[item.product_id] = {
                name: item.product_name || 'Unknown',
                total_sold: item.quantity || 0,
                category: 'General'
              };
            }
          });
          setTopProducts(
            Object.entries(productSales)
              .map(([id, data]) => ({ id, ...data }))
              .sort((a, b) => b.total_sold - a.total_sold)
              .slice(0, 10)
          );
        }
      } catch (e) {
        console.error('Error fetching top products:', e);
      }

      // Fetch weekly sales for chart
      try {
        const weekSales = await db.sales
          .filter((s: any) => !s.deleted_at && s.created_at >= sevenDaysAgoISO && storeFilter(s))
          .toArray();

        const weekReturns = await db.sales_returns
          .filter((r: any) => !r.deleted_at && r.created_at >= sevenDaysAgoISO && storeFilter(r))
          .toArray();

        const salesByDate: Record<string, number> = {};
        for (let i = 6; i >= 0; i--) {
          const date = new Date();
          date.setDate(date.getDate() - i);
          salesByDate[date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })] = 0;
        }

        weekSales.forEach((sale: any) => {
          const displayDate = new Date(sale.created_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
          if (salesByDate[displayDate] !== undefined) {
            salesByDate[displayDate] += sale.total_amount || 0;
          }
        });

        weekReturns.forEach((ret: any) => {
          const displayDate = new Date(ret.created_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
          if (salesByDate[displayDate] !== undefined) {
            salesByDate[displayDate] = Math.max(0, salesByDate[displayDate] - (ret.total_amount || 0));
          }
        });

        setSalesData(
          Object.entries(salesByDate).map(([date, total]) => ({
            date,
            total: Math.round(total * 100) / 100
          }))
        );
      } catch (e) {
        console.error('Error fetching weekly sales:', e);
      }
    } catch (error) {
      console.error('Unexpected error in dashboard:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (userProfile !== undefined) {
      fetchDashboardData();
    }
  }, [userProfile]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
  };

  const formatCurrency = (amount: number) => {
    return `NAD ${amount.toFixed(2)}`;
  };

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'completed':
      case 'paid':
        return 'bg-emerald-100 text-emerald-700';
      case 'pending':
      case 'partial':
        return 'bg-amber-100 text-amber-700';
      case 'overdue':
        return 'bg-red-100 text-red-700';
      default:
        return 'bg-gray-100 text-gray-700';
    }
  };

  const weekTotal = salesData.reduce((sum, d) => sum + d.total, 0);
  const avgDaily = salesData.length > 0 ? weekTotal / salesData.length : 0;
  const bestDay = salesData.length > 0 ? Math.max(...salesData.map(d => d.total)) : 0;
  const lowestDay = salesData.length > 0 ? Math.min(...salesData.filter(d => d.total > 0).map(d => d.total)) || 0 : 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <div className="relative">
            <Loader2 className="w-12 h-12 animate-spin text-indigo-600 mx-auto" />
            <div className="absolute inset-0 w-12 h-12 mx-auto border-4 border-indigo-200 rounded-full animate-ping opacity-25"></div>
          </div>
          <p className="mt-4 text-gray-500 font-medium">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
            Welcome to Dashboard
          </h1>
          <p className="text-slate-500 text-sm mt-1">Here's your business overview.</p>
        </div>
      </div>

       {/* Stat Cards */}
       <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
         {/* Total Sales */}
         <div className="glass rounded-xl p-5 md:p-6 border border-slate-100 hover-lift transition-all-smooth">
           <div className="flex items-center justify-between mb-4">
             <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center">
               <DollarSign className="w-6 h-6 text-emerald-600" />
             </div>
             <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
               Today
             </span>
           </div>
           <p className="text-2xl md:text-3xl font-bold text-slate-900">{formatCurrency(stats.totalSalesToday)}</p>
           <p className="text-sm text-slate-500 mt-2">Total Sales</p>
         </div>

          {/* Products */}
          <div className="glass rounded-xl p-5 md:p-6 border border-slate-100 hover-lift transition-all-smooth">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
                <Package className="w-6 h-6 text-blue-600" />
              </div>
              <span className="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-1 rounded-full">
                Inventory
              </span>
            </div>
            <p className="text-2xl md:text-3xl font-bold text-slate-900">{stats.totalRegisteredProducts.toLocaleString()}</p>
            <p className="text-sm text-slate-500 mt-2">Registered Products</p>
            <p className="text-xs text-slate-400 mt-1">{stats.totalProducts.toLocaleString()} active</p>
          </div>

          {/* Customers */}
          <div className="glass rounded-xl p-5 md:p-6 border border-slate-100 hover-lift transition-all-smooth">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center">
                <Users className="w-6 h-6 text-purple-600" />
              </div>
              <span className="text-xs font-medium text-purple-600 bg-purple-50 px-2 py-1 rounded-full">
                Customers
              </span>
            </div>
            <p className="text-2xl md:text-3xl font-bold text-slate-900">{stats.totalCustomers.toLocaleString()}</p>
            <p className="text-sm text-slate-500 mt-2">Total Customers</p>
            <p className="text-xs text-slate-400 mt-1">{stats.newCustomers.toLocaleString()} this month</p>
          </div>

         {/* Revenue */}
         <div className="glass rounded-xl p-5 md:p-6 border border-slate-100 hover-lift transition-all-smooth">
           <div className="flex items-center justify-between mb-4">
             <div className="w-12 h-12 bg-amber-100 rounded-xl flex items-center justify-center">
               <TrendingUp className="w-6 h-6 text-amber-600" />
             </div>
             <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-1 rounded-full">
               All Time
             </span>
           </div>
           <p className="text-2xl md:text-3xl font-bold text-slate-900">{formatCurrency(stats.totalRevenue)}</p>
           <p className="text-sm text-slate-500 mt-2">Revenue</p>
         </div>
        </div>

        {/* Target Progress Card */}
        {targetProgress && (
          <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-5 md:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-indigo-100 rounded-xl flex items-center justify-center">
                  <Target className="w-6 h-6 text-indigo-600" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Sales Target</h2>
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
                <p className="font-semibold text-gray-900">{formatCurrency(targetProgress.achievedAmount)}</p>
              </div>
              <div className="text-right">
                <p className="text-gray-500">Target</p>
                <p className="font-semibold text-gray-900">{formatCurrency(targetProgress.targetAmount)}</p>
              </div>
            </div>
          </div>
        )}

       {/* Charts Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Sales Chart */}
         <div className="lg:col-span-2 glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-5 md:p-6">
           <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
             <div>
               <h2 className="text-xl font-bold text-gray-900">Sales Overview</h2>
               <p className="text-sm text-gray-500">Last 7 days performance</p>
             </div>
             <div className="flex items-center gap-2 px-3 py-1.5 bg-indigo-50 rounded-lg">
               <div className="w-2 h-2 bg-indigo-500 rounded-full animate-pulse-slow"></div>
               <span className="text-sm font-medium text-indigo-700">Live</span>
             </div>
           </div>
           
            <div className="h-72 min-h-[200px]" style={{ position: 'relative' }}>
              {mounted && <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                 <defs>
                   <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                     <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.3}/>
                     <stop offset="95%" stopColor="#4f46e5" stopOpacity={0}/>
                   </linearGradient>
                 </defs>
                 <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                 <XAxis 
                   dataKey="date" 
                   tick={{ fontSize: 11, fill: '#9ca3af' }}
                   tickLine={false}
                   axisLine={{ stroke: '#e5e7eb' }}
                   dy={10}
                 />
                 <YAxis 
                   tick={{ fontSize: 11, fill: '#9ca3af' }}
                   tickLine={false}
                   axisLine={{ stroke: '#e5e7eb' }}
                   tickFormatter={(value) => `N${value}`}
                   dx={-10}
                 />
                 <Tooltip 
                   formatter={(value) => [formatCurrency(Number(value) || 0), 'Sales']}
                   contentStyle={{ 
                     backgroundColor: '#fff', 
                     border: 'none',
                     borderRadius: '12px',
                     boxShadow: '0 10px 40px -10px rgba(0,0,0,0.12)'
                   }}
                   labelStyle={{ color: '#6b7280', fontSize: '12px', marginBottom: '4px' }}
                 />
                 <Area 
                   type="monotone" 
                   dataKey="total" 
                   stroke="#4f46e5" 
                   strokeWidth={3}
                   fill="url(#salesGradient)"
                   name="Sales"
                 />
               </AreaChart>
              </ResponsiveContainer>}
            </div>
          </div>

          {/* Low Stock Products */}
         <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-5 md:p-6">
           <div className="flex items-center justify-between mb-6">
             <div>
               <h2 className="text-xl font-bold text-gray-900">Low Stock</h2>
               <p className="text-sm text-gray-500">Items needing restock</p>
             </div>
             <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center">
               <AlertTriangle className="w-5 h-5 text-red-500" />
             </div>
           </div>
           
           <div className="space-y-3 max-h-80 overflow-y-auto pr-1 custom-scrollbar">
             {lowStockProducts.length === 0 ? (
               <div className="text-center py-10">
                 <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                   <Package className="w-8 h-8 text-green-500" />
                 </div>
                 <p className="text-gray-900 font-medium">All stocked up!</p>
                 <p className="text-sm text-gray-500 mt-1">No products need restocking</p>
               </div>
             ) : (
               lowStockProducts.map((product, index) => (
                 <div 
                   key={product.id} 
                   className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl hover:bg-red-50 hover:scale-[1.02] transition-all duration-200 cursor-pointer group"
                 >
                   <div className="w-10 h-10 bg-white rounded-lg flex items-center justify-center shadow-sm group-hover:shadow-md transition-shadow">
                     <ShoppingBag className="w-5 h-5 text-gray-400 group-hover:text-red-500 transition-colors" />
                   </div>
                   <div className="flex-1 min-w-0">
                     <p className="font-semibold text-gray-900 truncate">{product.name}</p>
                     <p className="text-xs text-gray-500">{product.category || 'Uncategorized'}</p>
                   </div>
                   <div className="text-right">
                     <p className="text-sm font-bold text-red-600">{product.stock_quantity}</p>
                     <p className="text-xs text-gray-400">left</p>
                   </div>
                 </div>
               ))
             )}
           </div>
           
           {lowStockProducts.length > 0 && (
             <div className="mt-4 pt-4 border-t border-slate-100">
               <p className="text-xs text-gray-500 text-center">
                 Showing {lowStockProducts.length} products below minimum threshold
               </p>
             </div>
           )}
         </div>
       </div>

       {/* Quick Stats Footer - Glass Cards */}
       <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
         <div className="glass rounded-2xl p-5 text-white overflow-hidden hover-lift transition-all-smooth relative">
           <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/20 via-indigo-600/20 to-purple-600/20"></div>
           <div className="relative">
             <p className="text-indigo-100 text-sm font-medium">Total Revenue (Week)</p>
             <p className="text-2xl font-bold mt-2">{formatCurrency(weekTotal)}</p>
             <div className="flex items-center gap-1 mt-2 text-indigo-200 text-xs">
               <Receipt className="w-3 h-3" />
               7 days
             </div>
           </div>
         </div>

         <div className="glass rounded-2xl p-5 text-white overflow-hidden hover-lift transition-all-smooth relative">
           <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/20 via-green-500/20 to-teal-500/20"></div>
           <div className="relative">
             <p className="text-emerald-100 text-sm font-medium">Avg Daily Sales</p>
             <p className="text-2xl font-bold mt-2">{formatCurrency(avgDaily)}</p>
             <div className="flex items-center gap-1 mt-2 text-emerald-200 text-xs">
               <TrendingUp className="w-3 h-3" />
               Per day
             </div>
           </div>
         </div>

         <div className="glass rounded-2xl p-5 text-white overflow-hidden hover-lift transition-all-smooth relative">
           <div className="absolute inset-0 bg-gradient-to-br from-amber-500/20 via-orange-500/20 to-red-500/20"></div>
           <div className="relative">
             <p className="text-amber-100 text-sm font-medium">Best Day</p>
             <p className="text-2xl font-bold mt-2">{formatCurrency(bestDay)}</p>
             <div className="flex items-center gap-1 mt-2 text-amber-200 text-xs">
               <ArrowUpRight className="w-3 h-3" />
               Highest
             </div>
           </div>
         </div>

         <div className="glass rounded-2xl p-5 text-white overflow-hidden hover-lift transition-all-smooth relative">
           <div className="absolute inset-0 bg-gradient-to-br from-slate-600/20 via-slate-700/20 to-slate-800/20"></div>
           <div className="relative">
             <p className="text-slate-300 text-sm font-medium">Lowest Day</p>
             <p className="text-2xl font-bold mt-2">{formatCurrency(lowestDay)}</p>
             <div className="flex items-center gap-1 mt-2 text-slate-400 text-xs">
               <ArrowDownRight className="w-3 h-3" />
               Lowest
             </div>
           </div>
         </div>
       </div>

       {/* Recent Transactions & Top Selling Products */}
       <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
         {/* Recent Transactions Table */}
         <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-5 md:p-6">
           <div className="flex items-center justify-between mb-6">
             <div>
               <h2 className="text-xl font-bold text-gray-900">Recent Transactions</h2>
               <p className="text-sm text-gray-500">Latest sales and orders</p>
             </div>
             <button className="text-sm text-blue-600 hover:text-blue-700 font-medium hover-lift transition-all-smooth">
               View All
             </button>
           </div>
           
           <div className="overflow-x-auto">
             <table className="w-full">
               <thead>
                 <tr className="border-b border-slate-100">
                   <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider pb-3">Customer</th>
                   <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider pb-3">Amount</th>
                   <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider pb-3">Date</th>
                   <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider pb-3">Status</th>
                   <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider pb-3">Actions</th>
                 </tr>
               </thead>
               <tbody className="divide-y divide-gray-50">
                 {recentTransactions.length === 0 ? (
                   <tr>
                     <td colSpan={5} className="py-8 text-center text-gray-500">
                       No transactions yet
                     </td>
                   </tr>
                 ) : (
                   recentTransactions.slice(0, 5).map((transaction) => (
                     <tr key={transaction.id} className="hover:bg-slate-50 transition-colors">
                       <td className="py-3">
                         <p className="font-medium text-gray-900">{transaction.customer_name || 'Walk-in Customer'}</p>
                       </td>
                       <td className="py-3">
                         <p className="font-semibold text-gray-900">{formatCurrency(transaction.total_amount)}</p>
                       </td>
                       <td className="py-3">
                         <p className="text-sm text-gray-500">
                           {new Date(transaction.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                         </p>
                       </td>
                       <td className="py-3">
                         <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(transaction.status)}`}>
                           {transaction.status || 'completed'}
                         </span>
                       </td>
                       <td className="py-3 text-right">
                         <div className="flex items-center justify-end gap-1">
                           <button className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-blue-600 transition-colors duration-200">
                             <Eye className="w-4 h-4" />
                           </button>
                           <button className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-amber-600 transition-colors duration-200">
                             <Edit2 className="w-4 h-4" />
                           </button>
                           <button className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-red-600 transition-colors duration-200">
                             <Trash2 className="w-4 h-4" />
                           </button>
                         </div>
                       </td>
                     </tr>
                   ))
                 )}
               </tbody>
             </table>
           </div>
         </div>

         {/* Top Selling Products Bar Chart */}
         <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-5 md:p-6">
           <div className="flex items-center justify-between mb-6">
             <div>
               <h2 className="text-xl font-bold text-gray-900">Top Selling Products</h2>
               <p className="text-sm text-gray-500">Best performers by quantity</p>
             </div>
             <div className="w-10 h-10 bg-emerald-50 rounded-xl flex items-center justify-center">
               <TrendingUp className="w-5 h-5 text-emerald-500" />
             </div>
           </div>
           
            <div className="h-72" style={{ position: 'relative' }}>
              {topProducts.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center">
                    <Package className="w-12 h-12 text-gray-300 mx-auto mb-2" />
                    <p className="text-gray-500">No sales data yet</p>
                  </div>
                </div>
              ) : (mounted && <ResponsiveContainer width="100%" height="100%">
                 <BarChart data={topProducts} layout="vertical" margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                   <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={true} vertical={false} />
                   <XAxis 
                     type="number" 
                     tick={{ fontSize: 11, fill: '#9ca3af' }}
                     tickLine={false}
                     axisLine={{ stroke: '#e5e7eb' }}
                   />
                   <YAxis 
                     type="category" 
                     dataKey="name" 
                     tick={{ fontSize: 11, fill: '#6b7280' }}
                     tickLine={false}
                     axisLine={{ stroke: '#e5e7eb' }}
                     width={100}
                   />
                   <Tooltip 
                     formatter={(value) => [`${value} units`, 'Sold']}
                     contentStyle={{ 
                       backgroundColor: '#fff', 
                       border: 'none',
                       borderRadius: '12px',
                       boxShadow: '0 10px 40px -10px rgba(0,0,0,0.12)'
                     }}
                     labelStyle={{ color: '#6b7280', fontSize: '12px', marginBottom: '4px' }}
                   />
                   <Bar 
                     dataKey="total_sold" 
                     fill="#10b981" 
                     radius={[0, 4, 4, 0]}
                     barSize={24}
                   />
                 </BarChart>
               </ResponsiveContainer>
             )}
           </div>
         </div>
       </div>
    </div>
  );
}
