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
  Plus, Search, Filter, CheckCircle, Circle, AlertCircle,
  Clock, User, Calendar, MessageSquare, Edit2, Trash2,
  ChevronDown, ChevronUp, Loader2, Flag, Star, MoreHorizontal,
  X, Save, RefreshCw, ListChecks, Target, ArrowUp, ArrowDown
} from 'lucide-react';

interface Task {
  id: string;
  title: string;
  description: string;
  status: 'pending' | 'in_progress' | 'partial' | 'completed' | 'cancelled';
  priority: 'low' | 'medium' | 'high' | 'critical';
  assigned_to: string;
  assigned_name: string;
  created_by: string;
  creator_name: string;
  due_date: string;
  category: string;
  notes: string;
  progress: number;
  created_at: string;
  updated_at: string;
}

const PRIORITIES = [
  { value: 'low', label: 'Low', color: 'bg-slate-100 text-slate-600' },
  { value: 'medium', label: 'Medium', color: 'bg-blue-100 text-blue-700' },
  { value: 'high', label: 'High', color: 'bg-orange-100 text-orange-700' },
  { value: 'critical', label: 'Critical', color: 'bg-red-100 text-red-700' },
];

const STATUSES = [
  { value: 'pending', label: 'Pending', icon: Circle, color: 'text-slate-400' },
  { value: 'in_progress', label: 'In Progress', icon: Clock, color: 'text-blue-500' },
  { value: 'partial', label: 'Partially Complete', icon: AlertCircle, color: 'text-amber-500' },
  { value: 'completed', label: 'Completed', icon: CheckCircle, color: 'text-emerald-500' },
  { value: 'cancelled', label: 'Cancelled', icon: X, color: 'text-red-500' },
];

export default function Tasks() {
  const { userProfile } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [employees, setEmployees] = useState<{ id: string; name: string }[]>([]);
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    priority: 'medium' as Task['priority'],
    assigned_to: '',
    due_date: '',
    category: 'general',
    notes: ''
  });

  useEffect(() => {
    fetchTasks();
    fetchEmployees();
  }, []);

  const fetchTasks = async () => {
    setLoading(true);
    try {
      let data = await db.tasks.orderBy('created_at').reverse().toArray();

      if (userProfile?.role !== 'admin' && userProfile?.role !== 'super_admin') {
        data = data.filter(t => t.assigned_to === userProfile?.user_id);
      }

      setTasks(data || []);
    } catch (err) {
      console.error('Error fetching tasks:', err);
      setTasks([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployees = async () => {
    try {
      const data = await db.user_roles.filter((item: any) => item.is_active === true).toArray();
      setEmployees(data?.map((e: any) => ({ id: e.user_id, name: e.name })) || []);
    } catch (err) {
      console.error('Error fetching employees:', err);
    }
  };

  const handleCreateTask = async () => {
    if (!formData.title.trim()) return;
    setSaving(true);

    try {
      await dbAdd('tasks', {
        title: formData.title,
        description: formData.description,
        priority: formData.priority,
        assigned_to: formData.assigned_to || null,
        assigned_name: employees.find(e => e.id === formData.assigned_to)?.name || null,
        created_by: userProfile?.user_id,
        creator_name: userProfile?.name,
        due_date: formData.due_date || null,
        category: formData.category,
        notes: formData.notes,
        status: 'pending',
        progress: 0
      });

      setShowCreateModal(false);
      resetForm();
      await fetchTasks();
    } catch (err: any) {
      console.error('Error creating task:', err?.message || err);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateTask = async () => {
    if (!editingTask || !formData.title.trim()) return;
    setSaving(true);

    try {
      await dbUpdate('tasks', editingTask.id, {
        title: formData.title,
        description: formData.description,
        priority: formData.priority,
        assigned_to: formData.assigned_to || null,
        assigned_name: employees.find(e => e.id === formData.assigned_to)?.name || null,
        due_date: formData.due_date || null,
        category: formData.category,
        notes: formData.notes,
      });

      setShowEditModal(false);
      setEditingTask(null);
      resetForm();
      await fetchTasks();
    } catch (err: any) {
      console.error('Error updating task:', err?.message || err);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (taskId: string, status: Task['status']) => {
    const progressMap: Record<string, number> = {
      pending: 0,
      in_progress: 25,
      partial: 60,
      completed: 100,
      cancelled: 0
    };

    try {
      await dbUpdate('tasks', taskId, {
        status,
        progress: progressMap[status],
      });
      await fetchTasks();
    } catch (err) {
      console.error('Error updating status:', err);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!window.confirm('Are you sure you want to delete this task?')) return;
    try {
      await dbSoftDelete('tasks', taskId);
      await fetchTasks();
    } catch (err) {
      console.error('Error deleting task:', err);
    }
  };

  const handleUpdateProgress = async (taskId: string, progress: number) => {
    let status: Task['status'] = 'in_progress';
    if (progress >= 100) status = 'completed';
    else if (progress >= 60) status = 'partial';

    try {
      await dbUpdate('tasks', taskId, {
        progress,
        status,
      });
      await fetchTasks();
    } catch (err) {
      console.error('Error updating progress:', err);
    }
  };

  const openEditModal = (task: Task) => {
    setEditingTask(task);
    setFormData({
      title: task.title,
      description: task.description || '',
      priority: task.priority,
      assigned_to: task.assigned_to || '',
      due_date: task.due_date?.split('T')[0] || '',
      category: task.category || 'general',
      notes: task.notes || ''
    });
    setShowEditModal(true);
  };

  const resetForm = () => {
    setFormData({
      title: '',
      description: '',
      priority: 'medium',
      assigned_to: '',
      due_date: '',
      category: 'general',
      notes: ''
    });
  };

  const filteredTasks = tasks.filter(t => {
    if (searchQuery && !t.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !t.description?.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !t.assigned_name?.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
    return true;
  });

  const statusCounts = {
    total: tasks.length,
    pending: tasks.filter(t => t.status === 'pending').length,
    in_progress: tasks.filter(t => t.status === 'in_progress').length,
    partial: tasks.filter(t => t.status === 'partial').length,
    completed: tasks.filter(t => t.status === 'completed').length,
    cancelled: tasks.filter(t => t.status === 'cancelled').length,
  };

  const formatDate = (d: string) => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const isOverdue = (task: Task) => task.due_date && new Date(task.due_date) < new Date() && task.status !== 'completed' && task.status !== 'cancelled';

  const Modal = ({ title, onClose, onSave, children }: any) => (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold text-gray-900">{title}</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">
          {children}
        </div>
        <div className="flex justify-end gap-3 p-6 border-t">
          <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-100">Cancel</button>
          <button onClick={onSave} disabled={saving} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <Save className="w-4 h-4" /> Save
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-100 rounded-xl">
            <ListChecks className="w-6 h-6 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Tasks Management</h1>
            <p className="text-sm text-gray-500">Track, manage, and complete tasks</p>
          </div>
        </div>
        <button onClick={() => { resetForm(); setShowCreateModal(true); }} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
          <Plus className="w-4 h-4" /> New Task
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total', count: statusCounts.total, color: 'bg-slate-100 text-slate-700' },
          { label: 'Pending', count: statusCounts.pending, color: 'bg-slate-100 text-slate-600' },
          { label: 'In Progress', count: statusCounts.in_progress, color: 'bg-blue-100 text-blue-700' },
          { label: 'Partial', count: statusCounts.partial, color: 'bg-amber-100 text-amber-700' },
          { label: 'Completed', count: statusCounts.completed, color: 'bg-emerald-100 text-emerald-700' },
        ].map(s => (
          <div key={s.label} className="bg-white border border-slate-200 rounded-xl p-4 text-center">
            <p className={`text-2xl font-bold ${s.color.split(' ')[1]}`}>{s.count}</p>
            <p className="text-xs text-slate-500 mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input type="text" placeholder="Search tasks..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm" />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm">
            <option value="all">All Status</option>
            {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm">
            <option value="all">All Priority</option>
            {PRIORITIES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          <button onClick={fetchTasks} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-100">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tasks List */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
            <p className="mt-4 text-slate-500">Loading tasks...</p>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <ListChecks className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">No tasks found</p>
            <p className="text-sm text-slate-400 mt-1">Create a new task to get started</p>
          </div>
        ) : filteredTasks.map(task => {
          const StatusIcon = STATUSES.find(s => s.value === task.status)?.icon || Circle;
          const statusColor = STATUSES.find(s => s.value === task.status)?.color || 'text-slate-400';
          const priorityInfo = PRIORITIES.find(p => p.value === task.priority);
          const overdue = isOverdue(task);
          const isExpanded = expandedTask === task.id;

          return (
            <div key={task.id} className={`bg-white border rounded-xl transition-all ${overdue ? 'border-red-200' : 'border-slate-200'}`}>
              <div className="p-4">
                <div className="flex items-start gap-4">
                  <button onClick={() => handleStatusChange(task.id, task.status === 'completed' ? 'pending' : 'completed')} className="mt-1">
                    <StatusIcon className={`w-5 h-5 ${statusColor} hover:scale-110 transition-transform`} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className={`font-semibold ${task.status === 'completed' ? 'line-through text-slate-400' : 'text-gray-900'}`}>
                            {task.title}
                          </h3>
                          {overdue && <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-red-100 text-red-700">Overdue</span>}
                        </div>
                        {task.description && (
                          <p className="text-sm text-slate-500 mt-1 line-clamp-2">{task.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${priorityInfo?.color}`}>
                          {priorityInfo?.label}
                        </span>
                        <button onClick={() => openEditModal(task)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDeleteTask(task.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg">
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => setExpandedTask(isExpanded ? null : task.id)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg">
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-500">
                      {task.assigned_name && (
                        <span className="flex items-center gap-1"><User className="w-3 h-3" />{task.assigned_name}</span>
                      )}
                      {task.due_date && (
                        <span className={`flex items-center gap-1 ${overdue ? 'text-red-600 font-semibold' : ''}`}>
                          <Calendar className="w-3 h-3" />{formatDate(task.due_date)}
                        </span>
                      )}
                      <span className="flex items-center gap-1"><MessageSquare className="w-3 h-3" />{task.category}</span>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-3 flex items-center gap-3">
                      <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div className={`h-full rounded-full transition-all duration-500 ${
                          task.progress >= 100 ? 'bg-emerald-500' :
                          task.progress >= 60 ? 'bg-blue-500' :
                          task.progress >= 25 ? 'bg-amber-500' : 'bg-slate-300'
                        }`} style={{ width: `${task.progress}%` }} />
                      </div>
                      <span className="text-xs font-semibold text-slate-600 min-w-[3rem] text-right">{task.progress}%</span>
                    </div>
                  </div>
                </div>

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                    {task.notes && (
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase mb-1">Notes</p>
                        <p className="text-sm text-slate-700 bg-slate-50 rounded-lg p-3">{task.notes}</p>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {STATUSES.filter(s => s.value !== task.status && s.value !== 'cancelled').map(s => (
                        <button key={s.value} onClick={() => handleStatusChange(task.id, s.value)} className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all ${
                          task.status === s.value
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}>
                          {s.value === 'partial' ? 'Mark Partial' : s.value === 'completed' ? 'Mark Complete' : s.value === 'in_progress' ? 'Start' : s.label}
                        </button>
                      ))}
                      {/* Quick progress */}
                      <div className="flex items-center gap-1 ml-2">
                        {[0, 25, 50, 75, 100].map(p => (
                          <button key={p} onClick={() => handleUpdateProgress(task.id, p)} className={`px-2 py-1 text-xs rounded border ${
                            task.progress === p ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                          }`}>{p}%</button>
                        ))}
                      </div>
                    </div>
                    <div className="text-xs text-slate-400 flex gap-4">
                      <span>Created: {formatDate(task.created_at)}</span>
                      <span>Updated: {formatDate(task.updated_at)}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <Modal title="Create New Task" onClose={() => setShowCreateModal(false)} onSave={handleCreateTask}>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Title *</label>
            <input type="text" value={formData.title} onChange={e => setFormData(f => ({ ...f, title: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" placeholder="Task title" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <textarea value={formData.description} onChange={e => setFormData(f => ({ ...f, description: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" rows={3} placeholder="Task description" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Priority</label>
              <select value={formData.priority} onChange={e => setFormData(f => ({ ...f, priority: e.target.value as any }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                {PRIORITIES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
              <select value={formData.category} onChange={e => setFormData(f => ({ ...f, category: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                <option value="general">General</option>
                <option value="sales">Sales</option>
                <option value="inventory">Inventory</option>
                <option value="accounting">Accounting</option>
                <option value="hr">HR</option>
                <option value="purchasing">Purchasing</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Assign To</label>
              <select value={formData.assigned_to} onChange={e => setFormData(f => ({ ...f, assigned_to: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                <option value="">Unassigned</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Due Date</label>
              <input type="date" value={formData.due_date} onChange={e => setFormData(f => ({ ...f, due_date: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
            <textarea value={formData.notes} onChange={e => setFormData(f => ({ ...f, notes: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" rows={2} placeholder="Additional notes" />
          </div>
        </Modal>
      )}

      {/* Edit Modal */}
      {showEditModal && (
        <Modal title="Edit Task" onClose={() => { setShowEditModal(false); setEditingTask(null); }} onSave={handleUpdateTask}>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Title *</label>
            <input type="text" value={formData.title} onChange={e => setFormData(f => ({ ...f, title: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <textarea value={formData.description} onChange={e => setFormData(f => ({ ...f, description: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" rows={3} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Priority</label>
              <select value={formData.priority} onChange={e => setFormData(f => ({ ...f, priority: e.target.value as any }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                {PRIORITIES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
              <select value={formData.category} onChange={e => setFormData(f => ({ ...f, category: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                <option value="general">General</option>
                <option value="sales">Sales</option>
                <option value="inventory">Inventory</option>
                <option value="accounting">Accounting</option>
                <option value="hr">HR</option>
                <option value="purchasing">Purchasing</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Assign To</label>
              <select value={formData.assigned_to} onChange={e => setFormData(f => ({ ...f, assigned_to: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                <option value="">Unassigned</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Due Date</label>
              <input type="date" value={formData.due_date} onChange={e => setFormData(f => ({ ...f, due_date: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
            <textarea value={formData.notes} onChange={e => setFormData(f => ({ ...f, notes: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" rows={2} />
          </div>
        </Modal>
      )}
    </div>
  );
}
