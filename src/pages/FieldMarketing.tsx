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
  Search, Loader2, MapPin, Plus, X, Check, AlertCircle,
  Users, Calendar, Clock, LogIn, LogOut, Phone, User,
  Flag, Navigation, Filter, RefreshCw, Briefcase
} from 'lucide-react';

interface FieldTrip {
  id: string; employee_id: string; store_id: string;
  trip_type: string; destination: string; purpose: string;
  client_name: string; client_phone: string;
  departure_time: string; return_time: string;
  status: string; notes: string; result_notes: string;
  employee_name?: string; employee_code?: string;
}

interface Employee {
  id: string; full_name: string; employee_code: string; store_id: string;
}

export default function FieldMarketing() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [trips, setTrips] = useState<FieldTrip[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    employee_id: '', trip_type: 'marketing', destination: '', purpose: '',
    client_name: '', client_phone: '', notes: ''
  });

  // For returning from a trip
  const [returnNotes, setReturnNotes] = useState('');
  const [showReturnModal, setShowReturnModal] = useState<string | null>(null);

  useEffect(() => { fetchEmployees(); fetchTrips(); }, []);

  const fetchEmployees = async () => {
    let query = db.employees.filter((item: any) => item.is_active === true);
    const all = await query.toArray();
    let data = all.map(e => ({ id: e.id, full_name: e.full_name, employee_code: e.employee_code, store_id: e.store_id }));
    if (!isAdmin && userProfile?.store_id) {
      data = data.filter(e => e.store_id === userProfile.store_id);
    }
    data.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
    setEmployees(data);
  };

  const fetchTrips = async () => {
    try {
      setLoading(true);
      let data = await db.employee_field_trips.orderBy('departure_time').reverse().toArray();
      if (!isAdmin && userProfile?.store_id) {
        data = data.filter(t => t.store_id === userProfile.store_id);
      }
      data = data.slice(0, 50);

      const enriched = data.map(t => ({
        ...t,
        employee_name: employees.find(e => e.id === t.employee_id)?.full_name || 'Unknown',
        employee_code: employees.find(e => e.id === t.employee_id)?.employee_code || '',
      }));
      setTrips(enriched);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  };

  const handleStartTrip = async () => {
    if (!form.employee_id || !form.destination) {
      setError('Employee and destination are required');
      return;
    }
    try {
      setError(null);
      const emp = employees.find(e => e.id === form.employee_id);
      await dbAdd('employee_field_trips', {
        employee_id: form.employee_id,
        store_id: emp?.store_id || null,
        trip_type: form.trip_type,
        destination: form.destination,
        purpose: form.purpose || null,
        client_name: form.client_name || null,
        client_phone: form.client_phone || null,
        notes: form.notes || null,
        departure_time: new Date().toISOString(),
        status: 'in_progress',
        created_by: userProfile?.id,
      });
      setShowModal(false);
      resetForm();
      fetchTrips();
    } catch (err: any) { setError(err.message); }
  };

  const handleReturnTrip = async () => {
    if (!showReturnModal) return;
    try {
      setError(null);
      await dbUpdate('employee_field_trips', showReturnModal, {
        return_time: new Date().toISOString(),
        status: 'completed',
        result_notes: returnNotes || null,
      });

      setShowReturnModal(null);
      setReturnNotes('');
      fetchTrips();
    } catch (err: any) { setError(err.message); }
  };

  const handleCancelTrip = async (id: string) => {
    await dbUpdate('employee_field_trips', id, { status: 'cancelled' });
    fetchTrips();
  };

  const resetForm = () => {
    setForm({
      employee_id: '', trip_type: 'marketing', destination: '', purpose: '',
      client_name: '', client_phone: '', notes: ''
    });
  };

  const formatDateTime = (d: string) => d ? new Date(d).toLocaleString() : '-';
  const calcDuration = (dep: string, ret: string | null) => {
    if (!ret) return 'In progress';
    const ms = new Date(ret).getTime() - new Date(dep).getTime();
    const hours = Math.floor(ms / 3600000);
    const mins = Math.floor((ms % 3600000) / 60000);
    return `${hours}h ${mins}m`;
  };

  const activeTrips = trips.filter(t => t.status === 'in_progress');
  const todayTrips = trips.filter(t =>
    new Date(t.departure_time).toDateString() === new Date().toDateString()
  );

  const filtered = trips.filter(t => {
    if (filterStatus && t.status !== filterStatus) return false;
    if (filterType && t.trip_type !== filterType) return false;
    if (search && !t.employee_name?.toLowerCase().includes(search.toLowerCase()) &&
        !t.destination?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6 p-6" dir="ltr">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <MapPin className="w-7 h-7 text-indigo-600" />
            Field Marketing & External Visits
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Track employees going outside the store for marketing, deliveries, client visits
          </p>
        </div>
        <button onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 shadow-lg shadow-indigo-500/25">
          <Plus className="w-5 h-5" /> New Trip
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}

      {/* Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl p-4 text-white">
          <Navigation className="w-6 h-6 text-indigo-200 mb-1" />
          <p className="text-2xl font-bold">{trips.length}</p>
          <p className="text-xs text-indigo-200">Total Trips</p>
        </div>
        <div className="bg-green-50 border border-green-200 rounded-xl p-4">
          <LogIn className="w-5 h-5 text-green-600 mb-1" />
          <p className="text-2xl font-bold text-green-700">{activeTrips.length}</p>
          <p className="text-xs text-green-600">Active Now</p>
          {activeTrips.length > 0 && (
            <div className="mt-2 text-xs text-green-500">
              {activeTrips.map(t => (
                <div key={t.id} className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span>
                  {employees.find(e => e.id === t.employee_id)?.full_name} → {t.destination}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <Calendar className="w-5 h-5 text-blue-600 mb-1" />
          <p className="text-2xl font-bold text-blue-700">{todayTrips.length}</p>
          <p className="text-xs text-blue-600">Today's Trips</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <Flag className="w-5 h-5 text-amber-600 mb-1" />
          <p className="text-2xl font-bold text-amber-700">
            {trips.filter(t => t.status === 'completed').length}
          </p>
          <p className="text-xs text-amber-600">Completed</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="Search employee or destination..."
            value={search} onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
          <option value="">All Status</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select value={filterType} onChange={e => setFilterType(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
          <option value="">All Types</option>
          <option value="marketing">Marketing</option>
          <option value="delivery">Delivery</option>
          <option value="meeting">Meeting</option>
          <option value="client_visit">Client Visit</option>
          <option value="supplier_visit">Supplier Visit</option>
          <option value="other">Other</option>
        </select>
        <button onClick={fetchTrips} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Trips Table */}
      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Employee</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Type</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Destination</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Departure</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Return</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Duration</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-12 text-slate-400">No field trips found</td></tr>
                ) : filtered.map(trip => {
                  const isActive = trip.status === 'in_progress';
                  return (
                    <tr key={trip.id} className={`hover:bg-slate-50 transition-colors ${isActive ? 'bg-green-50/50' : ''}`}>
                      <td className="px-4 py-3">
                        <span className="font-medium text-slate-800">{trip.employee_name}</span>
                        <span className="text-xs text-slate-400 block">{trip.employee_code}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 capitalize">
                          {trip.trip_type.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-slate-700">{trip.destination}</span>
                        {trip.client_name && (
                          <span className="text-xs text-slate-400 block">
                            Client: {trip.client_name} {trip.client_phone ? `(${trip.client_phone})` : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600">{formatDateTime(trip.departure_time)}</td>
                      <td className="px-4 py-3 text-sm text-slate-600">
                        {trip.return_time ? formatDateTime(trip.return_time) : (
                          <span className="text-green-600 font-medium animate-pulse">In progress...</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-sm font-medium text-slate-600">
                        {calcDuration(trip.departure_time, trip.return_time)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          trip.status === 'in_progress' ? 'bg-green-100 text-green-700' :
                          trip.status === 'completed' ? 'bg-blue-100 text-blue-700' :
                          'bg-slate-100 text-slate-500'
                        }`}>{trip.status.replace(/_/g, ' ')}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {isActive && (
                            <>
                              <button onClick={() => setShowReturnModal(trip.id)}
                                className="flex items-center gap-1 px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs hover:bg-green-700 transition-colors">
                                <LogOut className="w-3 h-3" /> Return
                              </button>
                              <button onClick={() => handleCancelTrip(trip.id)}
                                className="p-1.5 rounded-lg hover:bg-red-100 text-red-500">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {trip.result_notes && (
                            <span className="text-xs text-slate-400 italic max-w-[120px] truncate" title={trip.result_notes}>
                              "{trip.result_notes}"
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* If active trips, show quick action bar */}
      {activeTrips.length > 0 && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-green-700 font-medium mb-2">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
            {activeTrips.length} employee(s) currently on field trip
          </div>
          {activeTrips.map(t => (
            <div key={t.id} className="flex items-center justify-between text-sm text-green-800 ml-4">
              <span>{employees.find(e => e.id === t.employee_id)?.full_name} → {t.destination}</span>
              <span className="text-green-600">{new Date(t.departure_time).toLocaleTimeString()}</span>
            </div>
          ))}
        </div>
      )}

      {/* New Trip Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">New Field Trip</h2>
              <button onClick={() => { setShowModal(false); resetForm(); }} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              {error && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Employee *</label>
                  <select value={form.employee_id} onChange={e => setForm({...form, employee_id: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                    <option value="">Select</option>
                    {employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Trip Type *</label>
                  <select value={form.trip_type} onChange={e => setForm({...form, trip_type: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                    <option value="marketing">Marketing</option>
                    <option value="delivery">Delivery</option>
                    <option value="meeting">Meeting</option>
                    <option value="client_visit">Client Visit</option>
                    <option value="supplier_visit">Supplier Visit</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Destination *</label>
                <input type="text" value={form.destination} onChange={e => setForm({...form, destination: e.target.value})}
                  placeholder="Address or area name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Purpose</label>
                <textarea value={form.purpose} onChange={e => setForm({...form, purpose: e.target.value})}
                  placeholder="Why is the employee going?"
                  rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Client Name</label>
                  <input type="text" value={form.client_name} onChange={e => setForm({...form, client_name: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Client Phone</label>
                  <input type="text" value={form.client_phone} onChange={e => setForm({...form, client_phone: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                <textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div className="p-3 bg-indigo-50 rounded-lg text-sm text-indigo-700">
                <Clock className="w-4 h-4 inline mr-1" />
                Departure time will be recorded as: {new Date().toLocaleString()}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => { setShowModal(false); resetForm(); }} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700">Cancel</button>
              <button onClick={handleStartTrip}
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 shadow-lg shadow-indigo-500/25">
                <Navigation className="w-4 h-4" /> Start Trip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Return Modal */}
      {showReturnModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowReturnModal(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">Record Return</h2>
              <button onClick={() => setShowReturnModal(null)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600">Record the employee's return and add any notes about the trip result.</p>
              <div className="p-3 bg-green-50 rounded-lg text-sm text-green-700">
                <Clock className="w-4 h-4 inline mr-1" />
                Return time: {new Date().toLocaleString()}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Trip Result / Notes</label>
                <textarea value={returnNotes} onChange={e => setReturnNotes(e.target.value)}
                  placeholder="What was accomplished? Any follow-up needed?"
                  rows={4} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowReturnModal(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700">Cancel</button>
              <button onClick={handleReturnTrip}
                className="flex items-center gap-2 px-6 py-2.5 bg-green-600 text-white rounded-xl hover:bg-green-700 shadow-lg shadow-green-500/25">
                <LogOut className="w-4 h-4" /> Record Return
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
