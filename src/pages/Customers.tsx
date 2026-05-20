import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { syncQueue } from '../db/sync/queue';
import { Search, Plus, X, ChevronLeft, ChevronRight, Loader2, Users, User, Edit2, Trash2, Phone, MapPin, Briefcase, CreditCard, FileText, ArrowUpDown, ArrowUp, ArrowDown, DollarSign, ShoppingCart } from 'lucide-react';

interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  phone2: string;
  national_id: string;
  address: string;
  work_address: string;
  customer_type: string;
  is_active: boolean;
  created_at: string;
  total_purchases?: number;
  balance?: number;
}

interface Sale {
  id: string;
  invoice_number: string;
  date: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  sale_type: string;
  status: string;
}

interface CustomerStats {
  customer_id: string;
  total_purchases: number;
  total_paid: number;
  balance: number;
}

const ITEMS_PER_PAGE = 10;

// Customer type options
const CUSTOMER_TYPES = [
  { value: 'regular', label: 'Regular', color: 'bg-blue-100 text-blue-700' },
  { value: 'vip', label: 'VIP', color: 'bg-purple-100 text-purple-700' },
  { value: 'bad_payer', label: 'Bad Payer', color: 'bg-red-100 text-red-700' },
  { value: 'thief', label: 'Thief', color: 'bg-orange-100 text-orange-700' },
  { value: 'transferred_to_collections', label: 'Collections', color: 'bg-gray-100 text-gray-700' },
];

type SortField = 'name' | 'total_purchases' | 'balance' | 'created_at';
type SortOrder = 'asc' | 'desc';

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const [showInvoicesModal, setShowInvoicesModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerInvoices, setCustomerInvoices] = useState<Sale[]>([]  );
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  
  // Filter and sort states
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    phone2: '',
    national_id: '',
    address: '',
    work_address: '',
    customer_type: 'regular' as string,
    is_active: true
  });

  const fetchCustomerStats = async (customerIds: string[]): Promise<CustomerStats[]> => {
    if (customerIds.length === 0) return [];
    
    try {
      const salesData = await db.sales
        .where('customer_id')
        .anyOf(customerIds)
        .toArray();
      
      const statsMap = new Map<string, CustomerStats>();
      
      salesData.forEach(sale => {
        if (sale.customer_id) {
          const existing = statsMap.get(sale.customer_id) || {
            customer_id: sale.customer_id,
            total_purchases: 0,
            total_paid: 0,
            balance: 0
          };
          existing.total_purchases += Number(sale.total_amount) || 0;
          existing.total_paid += Number(sale.paid_amount) || 0;
          existing.balance += Number(sale.remaining_amount) || 0;
          statsMap.set(sale.customer_id, existing);
        }
      });
      
      return Array.from(statsMap.values());
    } catch (error) {
      console.error('Error fetching customer stats:', error);
      return [];
    }
  };

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      
      // Get all customers from local DB
      let allCustomers = await db.customers.toArray();
      
      // Apply type filter
      if (typeFilter !== 'all') {
        allCustomers = allCustomers.filter(c => c.customer_type === typeFilter);
      }
      
      // Apply search filter
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        allCustomers = allCustomers.filter(c => 
          (c.name && c.name.toLowerCase().includes(q)) ||
          (c.phone && c.phone.toLowerCase().includes(q)) ||
          (c.national_id && c.national_id.toLowerCase().includes(q))
        );
      }
      
      // Get total count before pagination
      setTotalCount(allCustomers.length);
      
      // Fetch stats for these customers' IDs
      const customerIds = allCustomers.map(c => c.id);
      const stats = await fetchCustomerStats(customerIds);
      
      // Merge stats with customer data
      let customersWithStats = allCustomers.map(customer => {
        const customerStat = stats.find(s => s.customer_id === customer.id);
        return {
          ...customer,
          total_purchases: customerStat?.total_purchases || 0,
          balance: customerStat?.balance || 0
        };
      });
      
      // Sort in JavaScript
      customersWithStats = customersWithStats.sort((a, b) => {
        let aVal: any, bVal: any;
        
        if (sortField === 'total_purchases') {
          aVal = a.total_purchases || 0;
          bVal = b.total_purchases || 0;
        } else if (sortField === 'balance') {
          aVal = a.balance || 0;
          bVal = b.balance || 0;
        } else if (sortField === 'name') {
          aVal = a.name?.toLowerCase() || '';
          bVal = b.name?.toLowerCase() || '';
        } else {
          aVal = a.created_at || '';
          bVal = b.created_at || '';
        }
        
        if (sortOrder === 'asc') {
          return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
        } else {
          return aVal > bVal ? -1 : aVal < bVal ? 1 : 0;
        }
      });
      
      // Apply pagination in-memory
      const from = (currentPage - 1) * ITEMS_PER_PAGE;
      setCustomers(customersWithStats.slice(from, from + ITEMS_PER_PAGE));
    } catch (error) {
      console.error('Error fetching customers:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { 
    setCurrentPage(1); 
  }, [typeFilter, sortField, sortOrder]);
  
  useEffect(() => { fetchCustomers(); }, [currentPage, searchQuery, typeFilter, sortField, sortOrder]);

  const fetchCustomerInvoices = async (customerId: string) => {
    try {
      setInvoicesLoading(true);
      const data = await db.sales
        .where('customer_id')
        .equals(customerId)
        .filter(s => s.status !== 'cancelled')
        .toArray();
      (data as any[]).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setCustomerInvoices(data as any);
    } catch (error) {
      console.error('Error fetching invoices:', error);
    } finally {
      setInvoicesLoading(false);
    }
  };

  const handleViewInvoices = (customer: Customer) => {
    setSelectedCustomer(customer);
    fetchCustomerInvoices(customer.id);
    setShowInvoicesModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const now = new Date().toISOString();

      if (editingCustomer) {
        await db.customers.update(editingCustomer.id, {
          name: formData.name,
          phone: formData.phone || null,
          phone2: formData.phone2 || null,
          email: formData.email || null,
          national_id: formData.national_id || null,
          address: formData.address || null,
          work_address: formData.work_address || null,
          customer_type: formData.customer_type,
          is_active: formData.is_active,
          updated_at: now,
          sync_status: 'pending_update',
        } as any);
        await syncQueue.enqueue('customers', 'UPDATE', editingCustomer.id, { name: formData.name, phone: formData.phone, customer_type: formData.customer_type }, { id: editingCustomer.id });
      } else {
        const customerId = crypto.randomUUID();
        await db.customers.add({
          id: customerId,
          name: formData.name,
          name_ar: '',
          phone: formData.phone || null,
          phone2: formData.phone2 || null,
          email: formData.email || null,
          national_id: formData.national_id || null,
          address: formData.address || null,
          work_address: formData.work_address || null,
          customer_type: formData.customer_type,
          is_active: formData.is_active,
          total_purchases: 0,
          balance: 0,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          sync_status: 'pending_create',
          device_id: '',
          branch_id: null,
          version: 1,
          last_synced_at: null,
        } as any);
        await syncQueue.enqueue('customers', 'INSERT', customerId, { name: formData.name, phone: formData.phone, customer_type: formData.customer_type });
      }
      
      resetForm();
      setShowModal(false);
      fetchCustomers();
    } catch (error: any) {
      console.error('Error saving customer:', error);
      alert(error.message || 'Failed to save customer');
    }
  };

  const handleEdit = (customer: Customer) => {
    setEditingCustomer(customer);
    setFormData({
      name: customer.name || '',
      email: customer.email || '',
      phone: customer.phone || '',
      phone2: customer.phone2 || '',
      national_id: customer.national_id || '',
      address: customer.address || '',
      work_address: customer.work_address || '',
      customer_type: customer.customer_type || 'regular',
      is_active: customer.is_active ?? true,
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this customer?')) return;
    try {
      await db.customers.update(id, { is_active: false, sync_status: 'pending_update' } as any);
      await syncQueue.enqueue('customers', 'UPDATE', id, { is_active: false }, { id });
      fetchCustomers();
    } catch (error: any) {
      alert(error.message || 'Failed to delete customer');
    }
  };

  const resetForm = () => {
    setEditingCustomer(null);
    setFormData({ name: '', email: '', phone: '', phone2: '', national_id: '', address: '', work_address: '', customer_type: 'regular', is_active: true });
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-4 h-4 ml-1 opacity-40" />;
    return sortOrder === 'asc' ? <ArrowUp className="w-4 h-4 ml-1" /> : <ArrowDown className="w-4 h-4 ml-1" />;
  };

  const getCustomerTypeLabel = (type: string) => {
    const typeObj = CUSTOMER_TYPES.find(t => t.value === type);
    return typeObj?.label || type || 'Regular';
  };

  const getCustomerTypeColor = (type: string) => {
    const typeObj = CUSTOMER_TYPES.find(t => t.value === type);
    return typeObj?.color || 'bg-slate-100 text-slate-700';
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  };

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-primary-100 rounded-xl">
            <Users className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Customers</h1>
            <p className="text-sm text-gray-500">{totalCount} customers</p>
          </div>
        </div>
        <button
          onClick={() => { resetForm(); setShowModal(true); }}
          className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 shadow-lg font-semibold"
        >
          <Plus className="w-5 h-5" />
          Add Customer
        </button>
      </div>

      {/* Filters and Search */}
      <div className="bg-white/60 backdrop-blur p-4 rounded-2xl border border-slate-200/60 mb-6 space-y-4">
        <div className="flex flex-col md:flex-row gap-4">
          {/* Search */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, phone, or ID..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          
          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setCurrentPage(1); }}
            className="px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
          >
            <option value="all">All Types</option>
            {CUSTOMER_TYPES.map(type => (
              <option key={type.value} value={type.value}>{type.label}</option>
            ))}
          </select>
        </div>
        
        {/* Sort Options */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-500 font-medium">Sort by:</span>
          <button
            onClick={() => handleSort('name')}
            className={`px-3 py-1.5 rounded-lg border flex items-center ${sortField === 'name' ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-slate-200 hover:bg-slate-50'}`}
          >
            Name {getSortIcon('name')}
          </button>
          <button
            onClick={() => handleSort('total_purchases')}
            className={`px-3 py-1.5 rounded-lg border flex items-center ${sortField === 'total_purchases' ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-slate-200 hover:bg-slate-50'}`}
          >
            Purchases {getSortIcon('total_purchases')}
          </button>
          <button
            onClick={() => handleSort('balance')}
            className={`px-3 py-1.5 rounded-lg border flex items-center ${sortField === 'balance' ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-slate-200 hover:bg-slate-50'}`}
          >
            Balance {getSortIcon('balance')}
          </button>
          <button
            onClick={() => handleSort('created_at')}
            className={`px-3 py-1.5 rounded-lg border flex items-center ${sortField === 'created_at' ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-slate-200 hover:bg-slate-50'}`}
          >
            Date {getSortIcon('created_at')}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-6 py-3 text-xs font-semibold text-gray-600 uppercase">Customer</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-gray-600 uppercase">Phone(s)</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-gray-600 uppercase">National ID</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-gray-600 uppercase">Total Purchases</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-gray-600 uppercase">Balance</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-gray-600 uppercase">Type</th>
                <th className="text-center px-6 py-3 text-xs font-semibold text-gray-600 uppercase">Status</th>
                <th className="text-right px-6 py-3 text-xs font-semibold text-gray-600 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="px-6 py-16 text-center">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary-600" />
                  <p className="text-gray-500">Loading...</p>
                </td></tr>
              ) : customers.length === 0 ? (
                <tr><td colSpan={8} className="px-6 py-16 text-center">
                  <Users className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500">No customers found</p>
                </td></tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center">
                          <User className="w-5 h-5 text-primary-600" />
                        </div>
                        <div>
                          <p className="font-semibold text-gray-900">{c.name}</p>
                          {c.email && <p className="text-xs text-gray-500">{c.email}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm">
                        {c.phone && <div className="flex items-center gap-1 text-gray-700"><Phone className="w-3 h-3" />{c.phone}</div>}
                        {c.phone2 && <div className="flex items-center gap-1 text-gray-500 mt-0.5"><Phone className="w-3 h-3" />{c.phone2}</div>}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {c.national_id && (
                        <div className="flex items-center gap-1 text-sm text-gray-700">
                          <CreditCard className="w-3 h-3" />{c.national_id}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1 text-sm font-medium text-gray-900">
                        <ShoppingCart className="w-4 h-4 text-green-600" />
                        {formatCurrency(c.total_purchases || 0)}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className={`flex items-center gap-1 text-sm font-medium ${(c.balance || 0) > 0 ? 'text-red-600' : 'text-gray-900'}`}>
                        <DollarSign className="w-4 h-4" />
                        {formatCurrency(c.balance || 0)}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 text-xs font-medium rounded-full ${getCustomerTypeColor(c.customer_type)}`}>
                        {getCustomerTypeLabel(c.customer_type)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${c.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => handleViewInvoices(c)} className="p-2 text-green-600 hover:bg-green-50 rounded-lg" title="View Invoices">
                          <FileText className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleEdit(c)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"><Edit2 className="w-4 h-4" /></button>
                        <button onClick={() => handleDelete(c.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!loading && totalPages > 1 && (
          <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between">
            <p className="text-sm text-gray-600">
              Page {currentPage} of {totalPages} ({totalCount} total)
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40"><ChevronLeft className="w-5 h-5" /></button>
              <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40"><ChevronRight className="w-5 h-5" /></button>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between p-6 border-b">
              <h2 className="text-xl font-bold text-gray-900">
                {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
              </h2>
              <button onClick={() => { resetForm(); setShowModal(false); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {/* Name */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Full Name <span className="text-red-500">*</span></label>
                <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} required
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Customer full name" />
              </div>

              {/* National ID */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">National ID / Passport</label>
                <div className="relative">
                  <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input type="text" value={formData.national_id} onChange={e => setFormData({ ...formData, national_id: e.target.value })}
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="ID or passport number" />
                </div>
              </div>

              {/* Phone Numbers */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Phone 1</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input type="tel" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Primary phone" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Phone 2</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input type="tel" value={formData.phone2} onChange={e => setFormData({ ...formData, phone2: e.target.value })}
                      className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Secondary phone" />
                  </div>
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Email</label>
                <input type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Email address" />
              </div>

              {/* Address */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Home Address</label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                  <textarea value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} rows={2}
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Home address" />
                </div>
              </div>

              {/* Work Address */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Work Address</label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                  <textarea value={formData.work_address} onChange={e => setFormData({ ...formData, work_address: e.target.value })} rows={2}
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Work/employer address" />
                </div>
              </div>

              {/* Customer Type */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Customer Type</label>
                <select value={formData.customer_type} onChange={e => setFormData({ ...formData, customer_type: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500">
                  {CUSTOMER_TYPES.map(type => (
                    <option key={type.value} value={type.value}>{type.label}</option>
                  ))}
                </select>
              </div>

              {/* Status */}
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl">
                <span className="text-sm font-semibold text-gray-700">Active</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={formData.is_active}
                    onChange={e => setFormData({ ...formData, is_active: e.target.checked })} />
                  <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* Buttons */}
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => { resetForm(); setShowModal(false); }}
                  className="px-5 py-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 font-medium">Cancel</button>
                <button type="submit"
                  className="px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 font-semibold">
                  {editingCustomer ? 'Update Customer' : 'Add Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoices Modal */}
      {showInvoicesModal && selectedCustomer && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between p-6 border-b">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Customer Invoices</h2>
                <p className="text-sm text-gray-500">{selectedCustomer.name}</p>
              </div>
              <button onClick={() => { setShowInvoicesModal(false); setSelectedCustomer(null); setCustomerInvoices([]); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6">
              {/* Customer Summary */}
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="bg-blue-50 p-4 rounded-xl">
                  <div className="flex items-center gap-2 text-blue-600 mb-1">
                    <ShoppingCart className="w-5 h-5" />
                    <span className="text-sm font-medium">Total Purchases</span>
                  </div>
                  <p className="text-2xl font-bold text-blue-700">{formatCurrency(selectedCustomer.total_purchases || 0)}</p>
                </div>
                <div className="bg-green-50 p-4 rounded-xl">
                  <div className="flex items-center gap-2 text-green-600 mb-1">
                    <DollarSign className="w-5 h-5" />
                    <span className="text-sm font-medium">Total Paid</span>
                  </div>
                  <p className="text-2xl font-bold text-green-700">{formatCurrency((selectedCustomer.total_purchases || 0) - (selectedCustomer.balance || 0))}</p>
                </div>
                <div className={`p-4 rounded-xl ${(selectedCustomer.balance || 0) > 0 ? 'bg-red-50' : 'bg-gray-50'}`}>
                  <div className={`flex items-center gap-2 mb-1 ${(selectedCustomer.balance || 0) > 0 ? 'text-red-600' : 'text-gray-600'}`}>
                    <DollarSign className="w-5 h-5" />
                    <span className="text-sm font-medium">Remaining Balance</span>
                  </div>
                  <p className={`text-2xl font-bold ${(selectedCustomer.balance || 0) > 0 ? 'text-red-700' : 'text-gray-700'}`}>{formatCurrency(selectedCustomer.balance || 0)}</p>
                </div>
              </div>

              {/* Invoices Table */}
              {invoicesLoading ? (
                <div className="text-center py-8">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary-600" />
                  <p className="text-gray-500">Loading invoices...</p>
                </div>
              ) : customerInvoices.length === 0 ? (
                <div className="text-center py-8">
                  <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500">No invoices found for this customer</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Invoice #</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Date</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Type</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Total</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Paid</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Balance</th>
                        <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customerInvoices.map((invoice) => (
                        <tr key={invoice.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 text-sm font-medium text-gray-900">
                            {invoice.invoice_number || invoice.id.slice(0, 8)}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-600">
                            {new Date(invoice.date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${invoice.sale_type === 'cash' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                              {invoice.sale_type === 'cash' ? 'Cash' : 'Installment'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm text-right font-medium text-gray-900">
                            {formatCurrency(invoice.total_amount)}
                          </td>
                          <td className="px-4 py-3 text-sm text-right text-gray-600">
                            {formatCurrency(invoice.paid_amount)}
                          </td>
                          <td className="px-4 py-3 text-sm text-right font-medium text-red-600">
                            {formatCurrency(invoice.remaining_amount)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                              invoice.status === 'completed' ? 'bg-green-100 text-green-700' :
                              invoice.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                              'bg-red-100 text-red-700'
                            }`}>
                              {invoice.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
