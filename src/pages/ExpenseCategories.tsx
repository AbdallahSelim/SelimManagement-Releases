import React, { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import { List, Plus, Edit2, CheckCircle, XCircle } from 'lucide-react';

interface ExpenseCategory {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
}

export default function ExpenseCategories() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);

  // Form
  const [showModal, setShowModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null);
  const [formData, setFormData] = useState({ name: '', description: '', is_active: true });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      setLoading(true);
      const data = await db.expense_categories.orderBy('name').toArray();
      setCategories(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (cat: ExpenseCategory) => {
    setEditingCategory(cat);
    setFormData({ name: cat.name, description: cat.description || '', is_active: cat.is_active });
    setShowModal(true);
  };

  const handleAddNew = () => {
    setEditingCategory(null);
    setFormData({ name: '', description: '', is_active: true });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;

    try {
      setSaving(true);
      if (editingCategory) {
        await db.expense_categories.update(editingCategory.id, {
          name: formData.name,
          description: formData.description,
          is_active: formData.is_active,
          sync_status: 'pending_update',
          updated_at: nowISO(),
        } as any);
        await syncQueue.enqueue('expense_categories', 'UPDATE', editingCategory.id, {
          name: formData.name, description: formData.description, is_active: formData.is_active,
        }, { id: editingCategory.id });
      } else {
        const id = crypto.randomUUID();
        await db.expense_categories.add({
          id,
          ...createBaseEntity(),
          name: formData.name,
          description: formData.description,
          is_active: formData.is_active,
        } as any);
        await syncQueue.enqueue('expense_categories', 'INSERT', id, {
          name: formData.name, description: formData.description, is_active: formData.is_active,
        });
      }

      setShowModal(false);
      fetchCategories();
    } catch (err: any) {
      alert('Error saving category: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-12 text-center text-gray-500">
        You do not have permission to manage expense categories.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <List className="text-emerald-600" />
            Expense Categories
          </h1>
          <p className="text-gray-500 mt-1">Manage all options that appear when writing an expense.</p>
        </div>
        <button
          onClick={handleAddNew}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white font-medium rounded-xl shadow-sm hover:bg-emerald-700"
        >
          <Plus className="w-5 h-5" />
          Add Category
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-500">Loading Categories...</div>
        ) : categories.length === 0 ? (
          <div className="p-12 text-center text-gray-500">No categories found. Click Add to create one.</div>
        ) : (
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="px-6 py-3 font-semibold text-gray-500 text-sm">Category Name</th>
                <th className="px-6 py-3 font-semibold text-gray-500 text-sm hidden md:table-cell">Description</th>
                <th className="px-6 py-3 font-semibold text-gray-500 text-sm text-center">Status</th>
                <th className="px-6 py-3 font-semibold text-gray-500 text-sm text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categories.map((cat) => (
                <tr key={cat.id} className="hover:bg-slate-50">
                  <td className="px-6 py-4 font-medium">{cat.name}</td>
                  <td className="px-6 py-4 text-gray-500 text-sm hidden md:table-cell">{cat.description || '-'}</td>
                  <td className="px-6 py-4 text-center">
                    {cat.is_active ? (
                      <span className="px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-full flex items-center justify-center w-fit mx-auto gap-1">
                        <CheckCircle className="w-3 h-3" /> Active
                      </span>
                    ) : (
                      <span className="px-3 py-1 bg-gray-100 text-gray-800 text-xs font-semibold rounded-full flex items-center justify-center w-fit mx-auto gap-1">
                        <XCircle className="w-3 h-3" /> Disabled
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button
                      onClick={() => handleEdit(cat)}
                      className="p-1.5 text-blue-600 hover:bg-blue-50 rounded"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex flex-col items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-6 border-b">
              <h2 className="font-bold text-xl">{editingCategory ? 'Edit Category' : 'New Category'}</h2>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-2">Category Name</label>
                <input
                  required
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                />
              </div>
              
              <div>
                <label className="block text-sm font-semibold mb-2">Description <span className="text-gray-400 font-normal">(Optional)</span></label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                />
              </div>

              <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <label htmlFor="isActive" className="font-medium text-sm">
                  Active (Appears in lists)
                </label>
              </div>

              <div className="flex gap-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-2.5 hover:bg-slate-50 border border-slate-200 text-slate-700 font-medium rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-xl transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
