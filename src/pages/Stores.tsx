import React, { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import { 
  Store, Plus, Search, X, Building2, Edit2, Trash2, 
  MapPin, Phone, CheckCircle, AlertCircle 
} from 'lucide-react';

interface StoreData {
  id: string;
  name_en: string;
  name_ar: string;
  address: string;
  phone: string;
  store_category: 'store' | 'warehouse' | 'field';
  cash_prefix: string;
  laypay_prefix: string;
  receive_prefix: string;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
}

export default function Stores() {
  const { userProfile } = useAuth();
  const [stores, setStores] = useState<StoreData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [showModal, setShowModal] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreData | null>(null);
  const [uploading, setUploading] = useState(false);

  const [formData, setFormData] = useState({
    name_en: '',
    name_ar: '',
    address: '',
    phone: '',
    store_category: 'store' as 'store' | 'warehouse' | 'field',
    cash_prefix: '',
    laypay_prefix: '',
    receive_prefix: '',
    is_active: true,
    is_default: false
  });

  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const fetchStores = async () => {
    try {
      setLoading(true);
      let data = await db.stores
        .orderBy('created_at')
        .reverse()
        .toArray();

      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        data = data.filter((s: any) =>
          (s.name_en || '').toLowerCase().includes(q) ||
          (s.name_ar || '').toLowerCase().includes(q)
        );
      }

      setStores(data || []);
    } catch (err: any) {
      console.error('Error fetching stores:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStores();
  }, [searchQuery]);

  const handleAddNew = () => {
    setEditingStore(null);
    setFormData({
      name_en: '',
      name_ar: '',
      address: '',
      phone: '',
      store_category: 'store',
      cash_prefix: '',
      laypay_prefix: '',
      receive_prefix: '',
      is_active: true,
      is_default: false
    });
    setShowModal(true);
  };

  const handleEdit = (store: StoreData) => {
    setEditingStore(store);
    setFormData({
      name_en: store.name_en || '',
      name_ar: store.name_ar || '',
      address: store.address || '',
      phone: store.phone || '',
      store_category: store.store_category || 'store',
      cash_prefix: store.cash_prefix || '',
      laypay_prefix: store.laypay_prefix || '',
      receive_prefix: store.receive_prefix || '',
      is_active: store.is_active,
      is_default: store.is_default
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setUploading(true);

      // Validate prefixes
      if (formData.cash_prefix && formData.cash_prefix.length > 10) {
        throw new Error('Cash prefix must be 10 characters or less');
      }
      if (formData.laypay_prefix && formData.laypay_prefix.length > 10) {
        throw new Error('Laypay prefix must be 10 characters or less');
      }
      if (formData.receive_prefix && formData.receive_prefix.length > 10) {
        throw new Error('Receive prefix must be 10 characters or less');
      }

      if (editingStore) {
        await db.stores.update(editingStore.id, {
          name_en: formData.name_en,
          name_ar: formData.name_ar,
          address: formData.address,
          phone: formData.phone,
          store_category: formData.store_category,
          cash_prefix: formData.cash_prefix || null,
          laypay_prefix: formData.laypay_prefix || null,
          receive_prefix: formData.receive_prefix || null,
          is_active: formData.is_active,
          is_default: formData.is_default,
          sync_status: 'pending_update',
          updated_at: nowISO(),
        } as any);
        await syncQueue.enqueue('stores', 'UPDATE', editingStore.id, {
          name_en: formData.name_en, name_ar: formData.name_ar,
        }, { id: editingStore.id });
      } else {
        const id = crypto.randomUUID();
        await db.stores.add({
          id,
          ...createBaseEntity(),
          name_en: formData.name_en,
          name_ar: formData.name_ar,
          address: formData.address,
          phone: formData.phone,
          store_category: formData.store_category,
          cash_prefix: formData.cash_prefix || null,
          laypay_prefix: formData.laypay_prefix || null,
          receive_prefix: formData.receive_prefix || null,
          is_active: formData.is_active,
          is_default: formData.is_default,
        } as any);
        await syncQueue.enqueue('stores', 'INSERT', id, {
          name_en: formData.name_en, name_ar: formData.name_ar,
        });
      }

      setShowModal(false);
      fetchStores();
    } catch (err: any) {
      console.error('Error saving store:', err);
      alert(err.message || 'Failed to save store');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (storeId: string) => {
    if (!window.confirm('Are you sure you want to delete this store?')) return;
    try {
      await db.stores.update(storeId, { is_active: false, sync_status: 'pending_delete', updated_at: nowISO() } as any);
      await syncQueue.enqueue('stores', 'DELETE', storeId, { id: storeId }, { id: storeId });
      fetchStores();
    } catch (err: any) {
      alert('Failed to delete store: ' + err.message);
    }
  };

  const getCategoryBadge = (category: string) => {
    switch (category) {
      case 'warehouse':
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-700">
            Warehouse
          </span>
        );
      case 'field':
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-100 text-amber-700">
            Field
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-700">
            Store
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Building2 className="w-8 h-8 text-primary-600" />
            Stores Management
          </h1>
          <p className="text-gray-500 mt-1">
            Manage stores, warehouses, and field locations with invoice prefixes
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={handleAddNew}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 shadow-lg shadow-primary-500/30 transition-all font-semibold"
          >
            <Plus className="w-5 h-5" />
            Add Store
          </button>
        )}
      </div>

      {/* Info Panel */}
      <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
        <div className="text-sm text-blue-800 leading-relaxed">
          <p className="font-semibold mb-1">Invoice Numbering System:</p>
          <ul className="list-disc list-inside space-y-1">
            <li><strong>Cash Sales:</strong> [Cash Prefix] + DDMMYYYY + 4-digit number (e.g., CSH130320250001)</li>
            <li><strong>Installment/Laybuy:</strong> [Laypay Prefix] + 5-digit number (e.g., LAY00001)</li>
            <li><strong>Stock Receive:</strong> [Receive Prefix] + DDMMYYYY + 3-digit number (e.g., REC17032026-001)</li>
            <li>Each store must have unique prefixes to avoid invoice number conflicts</li>
          </ul>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white/60 backdrop-blur-xl p-4 rounded-2xl shadow-sm border border-slate-200/60">
        <div className="relative">
          <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search stores by name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 bg-white"
          />
        </div>
      </div>

      {/* Stores Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading ? (
          <div className="col-span-full text-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto mb-4"></div>
            <p className="text-gray-500">Loading stores...</p>
          </div>
        ) : error ? (
          <div className="col-span-full text-center py-12 text-red-500">
            Error: {error}
          </div>
        ) : stores.length === 0 ? (
          <div className="col-span-full text-center py-12 text-gray-500">
            <Store className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            No stores found. Add your first store!
          </div>
        ) : (
          stores.map((store) => (
            <div
              key={store.id}
              className={`bg-white/80 backdrop-blur-xl rounded-2xl shadow-sm border p-6 transition-all ${
                store.is_active 
                  ? 'border-slate-200/60 hover:border-primary-300' 
                  : 'border-red-200 opacity-60'
              }`}
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-bold text-lg text-gray-900">{store.name_en}</h3>
                  <p className="text-sm text-gray-500">{store.name_ar}</p>
                </div>
                {getCategoryBadge(store.store_category)}
              </div>

              <div className="space-y-2 mb-4">
                {store.address && (
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <MapPin className="w-4 h-4" />
                    <span>{store.address}</span>
                  </div>
                )}
                {store.phone && (
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <Phone className="w-4 h-4" />
                    <span>{store.phone}</span>
                  </div>
                )}
              </div>

              {/* Invoice Prefixes */}
              <div className="bg-slate-50 rounded-lg p-3 mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Invoice Prefixes</p>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <span className="text-slate-400">Cash:</span>{' '}
                    <span className="font-mono font-semibold">{store.cash_prefix || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Laybuy:</span>{' '}
                    <span className="font-mono font-semibold">{store.laypay_prefix || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Receive:</span>{' '}
                    <span className="font-mono font-semibold">{store.receive_prefix || 'N/A'}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  {store.is_default && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <CheckCircle className="w-3 h-3" /> Default
                    </span>
                  )}
                  <span className={`w-2 h-2 rounded-full ${store.is_active ? 'bg-emerald-500' : 'bg-red-500'}`}></span>
                </div>

                {isAdmin && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleEdit(store)}
                      className="p-2 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(store.id)}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white/90 backdrop-blur-xl rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-6 h-6 text-primary-600" />
                {editingStore ? 'Edit Store' : 'Add New Store'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-xl transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {/* Store Type */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Store Type</label>
                <select
                  value={formData.store_category}
                  onChange={(e) => setFormData({ ...formData, store_category: e.target.value as any })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white/50"
                >
                  <option value="store">Retail Store</option>
                  <option value="warehouse">Warehouse</option>
                  <option value="field">Field / External</option>
                </select>
              </div>

              {/* Names */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Name (English)</label>
                  <input
                    type="text"
                    value={formData.name_en}
                    onChange={(e) => setFormData({ ...formData, name_en: e.target.value })}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white/50"
                    placeholder="Main Store"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Name (Arabic)</label>
                  <input
                    type="text"
                    value={formData.name_ar}
                    onChange={(e) => setFormData({ ...formData, name_ar: e.target.value })}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white/50"
                    placeholder="Main Store"
                    required
                  />
                </div>
              </div>

              {/* Contact */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Address</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white/50"
                  placeholder="Street address, City"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Phone</label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white/50"
                  placeholder="+20 100 000 0000"
                />
              </div>

              {/* Invoice Prefixes */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                <p className="text-sm font-semibold text-slate-700 mb-3">Invoice Numbering Prefixes</p>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Cash Prefix</label>
                    <input
                      type="text"
                      value={formData.cash_prefix}
                      onChange={(e) => setFormData({ ...formData, cash_prefix: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white text-sm font-mono"
                      placeholder="CSH"
                      maxLength={10}
                    />
                    <p className="text-xs text-slate-400 mt-1">For cash sales</p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Laybuy Prefix</label>
                    <input
                      type="text"
                      value={formData.laypay_prefix}
                      onChange={(e) => setFormData({ ...formData, laypay_prefix: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white text-sm font-mono"
                      placeholder="LAY"
                      maxLength={10}
                    />
                    <p className="text-xs text-slate-400 mt-1">For installment sales</p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Receive Prefix</label>
                    <input
                      type="text"
                      value={formData.receive_prefix}
                      onChange={(e) => setFormData({ ...formData, receive_prefix: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white text-sm font-mono"
                      placeholder="REC"
                      maxLength={10}
                    />
                    <p className="text-xs text-slate-400 mt-1">For stock receive</p>
                  </div>
                </div>
              </div>

              {/* Status */}
              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Active</h4>
                  <p className="text-xs text-slate-500">Store is operational</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Default Store</h4>
                  <p className="text-xs text-slate-500">Primary store for new transactions</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={formData.is_default}
                    onChange={(e) => setFormData({ ...formData, is_default: e.target.checked })}
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-500"></div>
                </label>
              </div>

              {/* Buttons */}
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-6 py-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 font-semibold text-slate-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-6 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 shadow-lg shadow-primary-500/30 disabled:opacity-50 font-semibold transition-colors"
                >
                  {uploading ? 'Saving...' : (editingStore ? 'Update Store' : 'Create Store')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
