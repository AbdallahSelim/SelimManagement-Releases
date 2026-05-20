import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import {
  Search, Plus, Trash2, Edit, Loader2, AlertTriangle,
  Users, Phone, Mail, MapPin, CreditCard, FileText, DollarSign,
  ArrowUpRight, ArrowDownRight, X, Check, Eye, Download
} from 'lucide-react';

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

interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  is_active: boolean;
  created_at: string;
}

interface SupplierAccount {
  id: string;
  supplier_id: string;
  opening_balance: number;
  current_balance: number;
  total_purchases: number;
  total_paid: number;
  total_credit: number;
  credit_limit: number;
  last_transaction_date: string;
}

interface OutstandingInvoice {
  id: string;
  invoice_number: string;
  total_amount: number;
  paid_amount: number;
  subtotal?: number;
  discount_amount?: number;
  balance_due?: number;
  invoice_date: string;
  due_date?: string;
  payment_status: string;
}

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [accounts, setAccounts] = useState<Record<string, SupplierAccount>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [viewingSupplier, setViewingSupplier] = useState<Supplier | null>(null);
  const [supplierInvoices, setSupplierInvoices] = useState<OutstandingInvoice[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    contact_person: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    is_active: true
  });

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  const fetchSuppliers = async () => {
    try {
      setLoading(true);
      const data = await db.suppliers
        .filter((s: any) => !s.deleted_at)
        .toArray();

      data.sort((a: any, b: any) => (a.name || '').localeCompare(b.name || ''));
      setSuppliers(data || []);
    } catch (err) {
      console.error('Error fetching suppliers:', err);
      setError('Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  };

  const fetchAccounts = async () => {
    try {
      const data = await db.supplier_accounts
        .filter((a: any) => !a.deleted_at)
        .toArray();

      const accountsMap: Record<string, SupplierAccount> = {};
      data?.forEach(account => {
        accountsMap[account.supplier_id] = account;
      });
      setAccounts(accountsMap);
    } catch (err) {
      console.error('Error fetching accounts:', err);
    }
  };

  const fetchSupplierInvoices = async (supplierId: string) => {
    try {
      const data = await db.supplier_invoices
        .filter((i: any) => i.supplier_id === supplierId && !i.deleted_at)
        .toArray();

      data.sort((a: any, b: any) => (b.invoice_date || '').localeCompare(a.invoice_date || ''));
      setSupplierInvoices(data || []);
    } catch (err) {
      console.error('Error fetching invoices:', err);
      setSupplierInvoices([]);
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      contact_person: '',
      email: '',
      phone: '',
      address: '',
      city: '',
      is_active: true
    });
    setEditingSupplier(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingSupplier) {
        await dbUpdate('suppliers', editingSupplier.id, formData);
      } else {
        await dbAdd('suppliers', formData);
      }

      await fetchSuppliers();
      await fetchAccounts();
      setShowAddModal(false);
      resetForm();
    } catch (err) {
      console.error('Error saving supplier:', err);
      setError('Failed to save supplier');
    }
  };

  const handleEdit = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setFormData({
      name: supplier.name,
      contact_person: supplier.contact_person || '',
      email: supplier.email || '',
      phone: supplier.phone || '',
      address: supplier.address || '',
      city: supplier.city || '',
      is_active: supplier.is_active !== false
    });
    setShowAddModal(true);
  };

  const handleView = async (supplier: Supplier) => {
    setViewingSupplier(supplier);
    await fetchSupplierInvoices(supplier.id);
    setShowViewModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this supplier?')) return;

    try {
      await dbSoftDelete('suppliers', id);
      await fetchSuppliers();
    } catch (err) {
      console.error('Error deleting supplier:', err);
      setError('Failed to delete supplier');
    }
  };

  const handleToggleActive = async (supplier: Supplier) => {
    try {
      await dbUpdate('suppliers', supplier.id, { is_active: !supplier.is_active });
      await fetchSuppliers();
    } catch (err) {
      console.error('Error updating supplier:', err);
    }
  };

  useEffect(() => {
    fetchSuppliers();
    fetchAccounts();
  }, []);

  const filteredSuppliers = suppliers.filter(supplier =>
    supplier.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    supplier.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    supplier.phone?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalCredit = Object.values(accounts).reduce((sum, acc) => sum + (acc.total_credit || 0), 0);
  const activeSuppliers = suppliers.filter(s => s.is_active !== false).length;

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <Loader2 className="w-12 h-12 animate-spin text-indigo-600" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <Users className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Supplier Management</h1>
            <p className="text-sm text-gray-500">Manage suppliers and track accounts</p>
          </div>
        </div>
        <button
          onClick={() => { resetForm(); setShowAddModal(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-all"
        >
          <Plus className="w-4 h-4" />
          Add Supplier
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5 text-indigo-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{suppliers.length}</p>
          <p className="text-sm text-slate-500">Total Suppliers</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <Check className="w-5 h-5 text-emerald-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{activeSuppliers}</p>
          <p className="text-sm text-slate-500">Active Suppliers</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center">
              <CreditCard className="w-5 h-5 text-amber-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(totalCredit)}</p>
          <p className="text-sm text-slate-500">Total Credit</p>
        </div>
      </div>

      {/* Search */}
      <div className="glass rounded-xl p-4 mb-6">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-gray-500" />
            <input
              type="text"
              placeholder="Search suppliers by name, email or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>
        </div>
      </div>

      {/* Suppliers Table */}
      <div className="glass rounded-2xl border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Supplier</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Contact</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Account Balance</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Total Purchases</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Status</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    No suppliers found
                  </td>
                </tr>
              ) : (
                filteredSuppliers.map((supplier) => {
                  const account = accounts[supplier.id];
                  return (
                    <tr key={supplier.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-primary-100 rounded-full flex items-center justify-center">
                            <Users className="w-5 h-5 text-primary-600" />
                          </div>
                          <div>
                            <p className="font-medium text-gray-900">{supplier.name}</p>
                            <p className="text-sm text-slate-500">{supplier.contact_person || '-'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="space-y-1">
                          {supplier.phone && (
                            <p className="text-sm text-gray-700 flex items-center gap-2">
                              <Phone className="w-3 h-3" /> {supplier.phone}
                            </p>
                          )}
                          {supplier.email && (
                            <p className="text-sm text-gray-700 flex items-center gap-2">
                              <Mail className="w-3 h-3" /> {supplier.email}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className={`font-semibold ${(account?.current_balance || 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {formatCurrency(account?.current_balance || 0)}
                        </p>
                        {(account?.total_credit || 0) > 0 && (
                          <p className="text-xs text-amber-600">
                            Credit: {formatCurrency(account.total_credit)}
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-medium text-gray-900">
                          {formatCurrency(account?.total_purchases || 0)}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded text-xs font-medium ${
                          supplier.is_active !== false
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}>
                          {supplier.is_active !== false ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            onClick={() => handleView(supplier)}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleEdit(supplier)}
                            className="p-2 text-primary-600 hover:bg-primary-50 rounded-lg"
                            title="Edit"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleActive(supplier)}
                            className={`p-2 rounded-lg ${supplier.is_active !== false ? 'text-amber-600 hover:bg-amber-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
                            title={supplier.is_active !== false ? 'Deactivate' : 'Activate'}
                          >
                            {supplier.is_active !== false ? <ArrowDownRight className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => handleDelete(supplier.id)}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl m-4">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">
                {editingSupplier ? 'Edit Supplier' : 'Add New Supplier'}
              </h2>
              <button onClick={() => { setShowAddModal(false); resetForm(); }} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Supplier Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
                    placeholder="Company or person name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Contact Person</label>
                  <input
                    type="text"
                    value={formData.contact_person}
                    onChange={(e) => setFormData({ ...formData, contact_person: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
                    placeholder="Contact person name"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
                    placeholder="email@example.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Phone</label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
                    placeholder="+264 XX XXX XXXX"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Address</label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
                    placeholder="Street address"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">City</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
                    placeholder="City name"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  className="h-4 w-4 text-primary-600 rounded"
                />
                <label htmlFor="is_active" className="text-sm font-medium text-gray-700">
                  Active supplier
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => { setShowAddModal(false); resetForm(); }}
                  className="px-4 py-2 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
                >
                  {editingSupplier ? 'Update Supplier' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Details Modal */}
      {showViewModal && viewingSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl m-4">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">Supplier Details</h2>
              <button onClick={() => setShowViewModal(false)} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {/* Supplier Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                <div className="space-y-4">
                  <h3 className="font-semibold text-gray-900 text-lg">{viewingSupplier.name}</h3>
                  <div className="space-y-2 text-sm">
                    {viewingSupplier.contact_person && (
                      <p><span className="text-gray-500">Contact:</span> {viewingSupplier.contact_person}</p>
                    )}
                    {viewingSupplier.phone && (
                      <p><span className="text-gray-500">Phone:</span> {viewingSupplier.phone}</p>
                    )}
                    {viewingSupplier.email && (
                      <p><span className="text-gray-500">Email:</span> {viewingSupplier.email}</p>
                    )}
                    {viewingSupplier.address && (
                      <p><span className="text-gray-500">Address:</span> {viewingSupplier.address}</p>
                    )}
                    {viewingSupplier.city && (
                      <p><span className="text-gray-500">City:</span> {viewingSupplier.city}</p>
                    )}
                  </div>
                </div>

                {accounts[viewingSupplier.id] && (
                  <div className="glass rounded-xl p-4 space-y-3">
                    <h4 className="font-semibold text-gray-900">Account Summary</h4>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-gray-500">Current Balance</p>
                        <p className={`font-semibold ${(accounts[viewingSupplier.id].current_balance || 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {formatCurrency(accounts[viewingSupplier.id].current_balance)}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500">Total Purchases</p>
                        <p className="font-semibold text-gray-900">
                          {formatCurrency(accounts[viewingSupplier.id].total_purchases)}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500">Total Paid</p>
                        <p className="font-semibold text-blue-600">
                          {formatCurrency(accounts[viewingSupplier.id].total_paid)}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500">Credit Limit</p>
                        <p className="font-semibold text-gray-900">
                          {formatCurrency(accounts[viewingSupplier.id].credit_limit || 0)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Outstanding Invoices */}
              <div>
                <h4 className="font-semibold text-gray-900 mb-4">Outstanding Invoices</h4>
                {supplierInvoices.length === 0 ? (
                  <p className="text-gray-500 text-sm">No outstanding invoices</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Invoice #</th>
                          <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Date</th>
                          <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Total</th>
                          <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Paid</th>
                          <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Balance</th>
                          <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {supplierInvoices.map(invoice => (
                          <tr key={invoice.id}>
                            <td className="px-4 py-2 text-sm">{invoice.invoice_number}</td>
                            <td className="px-4 py-2 text-sm">{new Date(invoice.invoice_date).toLocaleDateString()}</td>
                            <td className="px-4 py-2 text-sm">{formatCurrency(invoice.total_amount)}</td>
                            <td className="px-4 py-2 text-sm">{formatCurrency(invoice.paid_amount)}</td>
                            <td className="px-4 py-2 text-sm font-semibold text-amber-600">{formatCurrency(invoice.balance_due || (invoice.total_amount - invoice.paid_amount))}</td>
                            <td className="px-4 py-2">
                              <span className={`px-2 py-1 rounded text-xs font-medium ${
                                invoice.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-800' :
                                invoice.payment_status === 'partial' ? 'bg-amber-100 text-amber-800' :
                                'bg-red-100 text-red-800'
                              }`}>
                                {invoice.payment_status}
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
        </div>
      )}
    </div>
  );
}