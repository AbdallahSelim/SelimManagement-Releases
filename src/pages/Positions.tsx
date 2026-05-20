import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';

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
import {
  Plus, Search, Pencil, X, Loader2, Briefcase, DollarSign,
  AlertCircle, Check, Hash, Users, Scale
} from 'lucide-react';

interface Position {
  id: string;
  name_en: string;
  name_ar: string;
  code: string;
  description: string;
  base_salary_min: number;
  base_salary_max: number;
  commission_weight: number;
  requires_manager: boolean;
  is_active: boolean;
}

export default function Positions() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Position | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name_en: '', name_ar: '', code: '', description: '',
    base_salary_min: 0, base_salary_max: 0,
    commission_weight: 1, requires_manager: false, is_active: true
  });

  useEffect(() => { fetchPositions(); }, []);

  const fetchPositions = async () => {
    try {
      const data = await db.employee_positions.orderBy('name_en').toArray();
      if (data) setPositions(data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ name_en: '', name_ar: '', code: '', description: '', base_salary_min: 0, base_salary_max: 0, commission_weight: 1, requires_manager: false, is_active: true });
    setShowModal(true);
  };

  const openEdit = (p: Position) => {
    setEditing(p);
    setForm({
      name_en: p.name_en, name_ar: p.name_ar || '', code: p.code,
      description: p.description || '', base_salary_min: p.base_salary_min,
      base_salary_max: p.base_salary_max, commission_weight: p.commission_weight,
      requires_manager: p.requires_manager, is_active: p.is_active
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.name_en || !form.code) { setError('Name and code are required'); return; }
    try {
      setSaving(true); setError(null);
      const payload = {
        name_en: form.name_en, name_ar: form.name_ar || null, code: form.code,
        description: form.description || null, base_salary_min: form.base_salary_min,
        base_salary_max: form.base_salary_max, commission_weight: form.commission_weight,
        requires_manager: form.requires_manager, is_active: form.is_active
      };
      if (editing) {
        await dbUpdate('employee_positions', editing.id, payload);
      } else {
        await dbAdd('employee_positions', payload);
      }
      setShowModal(false);
      fetchPositions();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  const handleToggle = async (p: Position) => {
    await dbUpdate('employee_positions', p.id, { is_active: !p.is_active });
    fetchPositions();
  };

  const filtered = positions.filter(p =>
    p.name_en.toLowerCase().includes(search.toLowerCase()) ||
    p.code.toLowerCase().includes(search.toLowerCase())
  );

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-300 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-700">Access Restricted</h2>
          <p className="text-slate-500 mt-2">Only administrators can manage positions.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Briefcase className="w-7 h-7 text-indigo-600" />
            Employee Positions
          </h1>
          <p className="text-slate-500 text-sm mt-1">Manage job positions, salary ranges, and commission weights</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-500/25">
          <Plus className="w-5 h-5" /> Add Position
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
        <input type="text" placeholder="Search positions..." value={search} onChange={e => setSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none" />
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.length === 0 ? (
            <div className="col-span-full text-center py-12 text-slate-400">No positions found</div>
          ) : filtered.map(p => (
            <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md transition-all">
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <h3 className="font-semibold text-slate-800">{p.name_en}</h3>
                  <p className="text-xs text-slate-400 font-mono">{p.code}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => openEdit(p)} className="p-1.5 rounded-lg hover:bg-indigo-50 text-slate-400 hover:text-indigo-600">
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {p.description && <p className="text-sm text-slate-500 mb-3">{p.description}</p>}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-slate-400 text-xs block">Salary Range</span>
                  <span className="font-medium text-slate-700">${p.base_salary_min.toLocaleString()} - ${p.base_salary_max.toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-xs block">Commission Weight</span>
                  <span className="font-medium text-indigo-600">{p.commission_weight}x</span>
                </div>
              </div>
              <div className="flex items-center gap-3 mt-3 pt-3 border-t border-slate-100">
                {p.name_ar && <span className="text-xs text-slate-500">{p.name_ar}</span>}
                <button onClick={() => handleToggle(p)}
                  className={`ml-auto text-xs px-2 py-1 rounded-full ${p.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                  {p.is_active ? 'Active' : 'Inactive'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => !saving && setShowModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">{editing ? 'Edit Position' : 'Add Position'}</h2>
              <button onClick={() => setShowModal(false)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              {error && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Name (EN) *</label>
                  <input type="text" value={form.name_en} onChange={e => setForm({...form, name_en: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Name (AR)</label>
                  <input type="text" value={form.name_ar} onChange={e => setForm({...form, name_ar: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Code *</label>
                  <input type="text" value={form.code} onChange={e => setForm({...form, code: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Commission Weight</label>
                  <input type="number" step="0.25" value={form.commission_weight} onChange={e => setForm({...form, commission_weight: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Min Salary ($)</label>
                  <input type="number" value={form.base_salary_min} onChange={e => setForm({...form, base_salary_min: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Max Salary ($)</label>
                  <input type="number" value={form.base_salary_max} onChange={e => setForm({...form, base_salary_max: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})} rows={2}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
              </div>
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.requires_manager} onChange={e => setForm({...form, requires_manager: e.target.checked})}
                    className="rounded border-slate-300 text-indigo-600" />
                  <span className="text-sm text-slate-700">Requires Manager Approval</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.is_active} onChange={e => setForm({...form, is_active: e.target.checked})}
                    className="rounded border-slate-300 text-indigo-600" />
                  <span className="text-sm text-slate-700">Active</span>
                </label>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowModal(false)} disabled={saving} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100">Cancel</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} {editing ? 'Update' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
