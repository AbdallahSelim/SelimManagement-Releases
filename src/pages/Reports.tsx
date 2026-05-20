import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  AreaChart, Area, PieChart, Pie, Cell, Legend 
} from 'recharts';
import { 
  Search, Upload, Loader2, Package, Users, CreditCard, TrendingUp, 
  AlertTriangle, FileText, Calendar, BarChart2, PieChart as PieIcon 
} from 'lucide-react';

interface SalesData {
  date: string;
  total: number;
}

interface ProductPerformance {
  name: string;
  sales: number;
  stock: number;
}

interface CustomerStats {
  total: number;
  new: number;
  active: number;
}

export default function Reports() {
  const [mounted, setMounted] = useState(false);
  const [salesData, setSalesData] = useState<SalesData[]>([]);
  const [productPerformance, setProductPerformance] = useState<ProductPerformance[]>([]);
  const [customerStats, setCustomerStats] = useState<CustomerStats>({
    total: 0,
    new: 0,
    active: 0
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');
  useEffect(() => { setMounted(true); }, []);

  // Format currency
  const formatCurrency = (amount: number) => {
    return `NAD ${amount.toFixed(2)}`;
  };

  // Fetch sales data for charts
  const fetchSalesData = async () => {
    try {
      setLoading(true);
      
      let days = 30;
      if (timeRange === '7d') days = 7;
      else if (timeRange === '90d') days = 90;
      
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      
      let data = await db.sales
        .filter(s => !s.deleted_at && s.status === 'completed' && s.date >= startDate.toISOString())
        .toArray();
      
      data.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      
      // Group by date
      const salesByDate: Record<string, number> = {};
      data?.forEach(sale => {
        const date = new Date(sale.date).toLocaleDateString('en-US', { 
          month: 'short', 
          day: 'numeric' 
        });
        if (!salesByDate[date]) {
          salesByDate[date] = 0;
        }
        salesByDate[date] += sale.total_amount || 0;
      });
      
      const formattedData = Object.entries(salesByDate)
        .map(([date, total]) => ({ date, total: Math.round(total * 100) / 100 }))
        .sort((a, b) => 
          new Date(`2023 ${a.date}`).getTime() - new Date(`2023 ${b.date}`).getTime()
        );
      
      setSalesData(formattedData);
    } catch (err) {
      console.error('Error fetching sales data:', err);
      setError('Failed to load sales data');
    } finally {
      setLoading(false);
    }
  };

  // Fetch product performance data
  const fetchProductPerformance = async () => {
    try {
      // Get products with their sales and stock
      const products = await db.products
        .filter(p => !p.deleted_at)
        .toArray();
      
      // Get sales data for products
      const salesItems = await db.sale_items
        .filter(i => !i.deleted_at)
        .toArray();
      
      // Aggregate sales by product
      const productSales: Record<string, number> = {};
      salesItems?.forEach(item => {
        if (productSales[item.product_name]) {
          productSales[item.product_name] += item.quantity || 0;
        } else {
          productSales[item.product_name] = item.quantity || 0;
        }
      });
      
      // Combine with product data
      const performanceData = products.map(product => ({
        name: product.name,
        sales: productSales[product.name] || 0,
        stock: product.stock_quantity || 0
      })).sort((a, b) => b.sales - a.sales).slice(0, 10); // Top 10
      
      setProductPerformance(performanceData);
    } catch (err) {
      console.error('Error fetching product performance:', err);
      // Don't set error for this as it's not critical
    }
  };

  // Fetch customer statistics
  const fetchCustomerStats = async () => {
    try {
      const allCustomers = await db.customers.toArray();
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const recentCustomers = allCustomers.filter(c => c.created_at >= thirtyDaysAgo);
      
      const totalCustomers = allCustomers.length || 0;
      const newCustomers = recentCustomers.length || 0;
      
      setCustomerStats({
        total: totalCustomers,
        new: newCustomers,
        active: totalCustomers // Simplified - in reality would check recent activity
      });
    } catch (err) {
      console.error('Error fetching customer stats:', err);
      setError('Failed to load customer statistics');
    }
  };

  useEffect(() => {
    fetchSalesData();
    fetchProductPerformance();
    fetchCustomerStats();
  }, [timeRange]);

  const handleTimeRangeChange = (range: '7d' | '30d' | '90d') => {
    setTimeRange(range);
  };

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <Loader2 className="w-12 h-12 animate-spin text-indigo-600 mx-auto" />
            <p className="mt-4 text-gray-500 font-medium">Loading reports...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="glass rounded-xl p-6 text-center">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-red-800 mb-2">Error Loading Reports</h3>
          <p className="text-red-600">{error}</p>
        </div>
      </div>
    );
  }

  const weekTotal = salesData.reduce((sum, d) => sum + d.total, 0);
  const avgDaily = salesData.length > 0 ? weekTotal / salesData.length : 0;
  const bestDay = salesData.length > 0 ? Math.max(...salesData.map(d => d.total)) : 0;

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl hover-lift transition-all-smooth">
            <BarChart2 className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Reports & Analytics</h1>
            <p className="text-sm text-gray-500">Business insights and performance metrics</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex space-x-2">
            <button
              onClick={() => handleTimeRangeChange('7d')}
              className={`px-3 py-1.5 rounded text-sm font-medium transition-all-smooth ${
                timeRange === '7d' 
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-600 hover:bg-slate-100'
              }`}
            >
              7D
            </button>
            <button
              onClick={() => handleTimeRangeChange('30d')}
              className={`px-3 py-1.5 rounded text-sm font-medium transition-all-smooth ${
                timeRange === '30d' 
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-600 hover:bg-slate-100'
              }`}
            >
              30D
            </button>
            <button
              onClick={() => handleTimeRangeChange('90d')}
              className={`px-3 py-1.5 rounded text-sm font-medium transition-all-smooth ${
                timeRange === '90d' 
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-600 hover:bg-slate-100'
              }`}
            >
              90D
            </button>
          </div>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {/* Total Sales */}
        <div className="glass rounded-xl p-5 hover-lift transition-all-smooth">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
            </div>
            <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
              Period
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(weekTotal)}</p>
          <p className="text-sm text-slate-500 mt-1">Total Sales</p>
        </div>

        {/* Average Daily */}
        <div className="glass rounded-xl p-5 hover-lift transition-all-smooth">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <Calendar className="w-5 h-5 text-blue-600" />
            </div>
            <span className="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-1 rounded-full">
              Daily Avg
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(avgDaily)}</p>
          <p className="text-sm text-slate-500 mt-1">Average Daily</p>
        </div>

        {/* Best Day */}
        <div className="glass rounded-xl p-5 hover-lift transition-all-smooth">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-1 rounded-full">
              Peak
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(bestDay)}</p>
          <p className="text-sm text-slate-500 mt-1">Best Day</p>
        </div>

        {/* Customers */}
        <div className="glass rounded-xl p-5 hover-lift transition-all-smooth">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-purple-100 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5 text-purple-600" />
            </div>
            <span className="text-xs font-medium text-purple-600 bg-purple-50 px-2 py-1 rounded-full">
              Customers
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{customerStats.total}</p>
          <p className="text-sm text-slate-500 mt-1">Total Customers</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Sales Trend */}
        <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Sales Trend</h2>
              <p className="text-sm text-gray-500">{timeRange === '7d' ? 'Last 7 days' : timeRange === '30d' ? 'Last 30 days' : 'Last 90 days'} performance</p>
            </div>
          </div>
          
            <div className="h-64" style={{ position: 'relative' }}>
              {salesData.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <p className="text-gray-500">No sales data available</p>
                </div>
              ) : (mounted && <ResponsiveContainer width="100%" height="100%">
                 <AreaChart data={salesData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                   <defs>
                     <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                       <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.2}/>
                       <stop offset="100%" stopColor="#3b82f6" stopOpacity={0}/>
                     </linearGradient>
                   </defs>
                   <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                   <XAxis 
                     dataKey="date" 
                     tick={{ fontSize: 11, fill: '#9ca3af' }}
                     tickLine={false}
                     axisLine={{ stroke: '#e5e7eb' }}
                   />
                   <YAxis 
                     tick={{ fontSize: 11, fill: '#9ca3af' }}
                     tickLine={false}
                     axisLine={{ stroke: '#e5e7eb' }}
                     tickFormatter={(value) => formatCurrency(Number(value))}
                   />
                   <Tooltip 
                     formatter={(value) => [formatCurrency(Number(value) || 0), 'Sales']}
                     contentStyle={{ 
                       backgroundColor: '#fff', 
                       border: 'none',
                       borderRadius: '12px',
                       boxShadow: '0 10px 40px -10px rgba(0,0,0,0.12)'
                     }}
                   />
                   <Area 
                     type="monotone" 
                     dataKey="total" 
                     stroke="#3b82f6" 
                     strokeWidth={2}
                     fill="url(#salesGradient)"
                   />
                 </AreaChart>
                 </ResponsiveContainer>
             )}
           </div>

        {/* Product Performance */}
        <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Top Performing Products</h2>
              <p className="text-sm text-gray-500">By sales volume</p>
            </div>
          </div>
          
           <div className="h-64" style={{ position: 'relative' }}>
             {productPerformance.length === 0 ? (
               <div className="flex items-center justify-center h-full">
                 <p className="text-gray-500">No product data available</p>
               </div>
             ) : (mounted && <ResponsiveContainer width="100%" height="100%">
                <BarChart data={productPerformance} layout="vertical" margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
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
                    width={120}
                  />
                  <Tooltip 
                    formatter={(value) => [`${value} units`, 'Sold']}
                    contentStyle={{ 
                      backgroundColor: '#fff', 
                      border: 'none',
                      borderRadius: '12px',
                      boxShadow: '0 10px 40px -10px rgba(0,0,0,0.12)'
                    }}
                  />
                   <Bar 
                     dataKey="sales" 
                     fill="#10b981" 
                     radius={[0, 4, 4, 0]}
                     barSize={20}
                   />
                 </BarChart>
                 </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Customer Insights */}
      <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-6 mt-6">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Customer Insights</h2>
        <div className="grid grid-cols-1 gap-4">
          <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-lg">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{customerStats.total}</h3>
              <p className="text-sm text-gray-500">Total Customers</p>
            </div>
          </div>
          <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-lg">
            <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{customerStats.new}</h3>
              <p className="text-sm text-gray-500">New Customers (30 days)</p>
            </div>
          </div>
          <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-lg">
            <div className="w-10 h-10 bg-purple-100 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5 text-purple-600" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{customerStats.active}</h3>
              <p className="text-sm text-gray-500">Active Customers</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
