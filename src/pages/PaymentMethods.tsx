import React, { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import { CreditCard, Plus, Search, Building2, Edit2, CheckCircle, Trash2, X, AlertCircle } from 'lucide-react';

interface PaymentMethod {
  id: string;
  name: string;
  type: 'cash_like' | 'bank';
  is_active: boolean;
}

export default function PaymentMethods() {
  const { userProfile } = useAuth();
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingMethod, setEditingMethod] = useState<PaymentMethod | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    type: 'cash_like' as 'cash_like' | 'bank',
    is_active: true
  });

  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const fetchMethods = async () => {
    try {
      setLoading(true);
      let data = await db.payment_methods
        .orderBy('created_at')
        .reverse()
        .toArray();
      
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        data = data.filter((m: any) =>
          (m.name || '').toLowerCase().includes(q)
        );
      }

      setMethods(data || []);
    } catch (err) {
      console.error('Error fetching payment methods:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMethods();
  }, [searchQuery]);

  const handleAddNew = () => {
    setEditingMethod(null);
    setFormData({ name: '', type: 'cash_like', is_active: true });
    setShowModal(true);
  };

  const handleEdit = (method: PaymentMethod) => {
    setEditingMethod(method);
    setFormData({ 
      name: method.name, 
      type: method.type, 
      is_active: method.is_active 
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    
    try {
      if (editingMethod) {
        await db.payment_methods.update(editingMethod.id, {
          ...formData,
          sync_status: 'pending_update',
          updated_at: nowISO(),
        } as any);
        await syncQueue.enqueue('payment_methods', 'UPDATE', editingMethod.id, formData, { id: editingMethod.id });
      } else {
        const id = crypto.randomUUID();
        await db.payment_methods.add({
          id,
          ...createBaseEntity(),
          ...formData,
        } as any);
        await syncQueue.enqueue('payment_methods', 'INSERT', id, formData);
      }
      setShowModal(false);
      fetchMethods();
    } catch (err: any) {
      alert(err.message || 'Error saving payment method');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <CreditCard className="w-8 h-8 text-primary-600" />
            Payment Methods
          </h1>
          <p className="text-gray-500 mt-1">Manage payment methods, determining cash-like vs bank deposits.</p>
        </div>

        {isAdmin && (
          <button onClick={handleAddNew} className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700">
            <Plus className="w-5 h-5" />
            Add Method
          </button>
        )}
      </div>

      <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5" />
        <div className="text-sm text-blue-800 leading-relaxed">
          <p><strong>Cash Like:</strong> Payments go to the drawer and can be handed over to admins at closing.</p>
          <p><strong>Bank:</strong> Payments go straight to bank balances and are excluded from physical drawer reconciliations.</p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200">
        <div className="relative">
          <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search payment methods..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border rounded-xl"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading ? (
          <div className="col-span-full text-center py-12 text-gray-500">Loading...</div>
        ) : methods.length === 0 ? (
          <div className="col-span-full text-center py-12 text-gray-500">No payment methods found.</div>
        ) : (
          methods.map(method => (
            <div key={method.id} className="bg-white rounded-2xl shadow-sm border p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-bold text-lg text-gray-900">{method.name}</h3>
                </div>
                <span className={`px-2.5 py-1 text-xs font-semibold rounded-full ${method.type === 'cash_like' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                  {method.type === 'cash_like' ? 'Cash Like' : 'Bank'}
                </span>
              </div>
              
              <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                <span className={`flex items-center gap-1 text-xs font-semibold ${method.is_active ? 'text-green-600' : 'text-red-600'}`}>
                  <CheckCircle className="w-3 h-3" /> {method.is_active ? 'Active' : 'Disabled'}
                </span>
                {isAdmin && (
                  <button onClick={() => handleEdit(method)} className="p-2 text-slate-400 hover:text-primary-600 rounded-lg">
                    <Edit2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex flex-col items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex justify-between p-6 border-b">
              <h2 className="text-xl font-bold">{editingMethod ? 'Edit Method' : 'Add New Method'}</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600"><X /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-2">Name</label>
                <input required type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full px-4 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2">Method Type</label>
                <select value={formData.type} onChange={e => setFormData({...formData, type: e.target.value as any})} className="w-full px-4 py-2 border rounded-xl">
                  <option value="cash_like">Cash Like (Goes to physical drawer)</option>
                  <option value="bank">Bank (Deposited directly to bank account)</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="isActive" checked={formData.is_active} onChange={e => setFormData({...formData, is_active: e.target.checked})} className="rounded text-primary-600 focus:ring-primary-500" />
                <label htmlFor="isActive" className="text-sm font-semibold">Is Active</label>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={() => setShowModal(false)} className="px-5 py-2 hover:bg-gray-100 rounded-xl">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-primary-600 text-white rounded-xl">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
