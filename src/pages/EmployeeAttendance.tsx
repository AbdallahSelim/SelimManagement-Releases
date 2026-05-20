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
  Search, Loader2, Clock, Check, X, AlertCircle, Calendar,
  Users, Filter, Plus, UserCheck, UserX, UserMinus,
  LogIn, LogOut, MapPin, RefreshCw, Briefcase
} from 'lucide-react';

interface Attendance {
  id: string; employee_id: string; store_id: string;
  attendance_date: string; clock_in: string; clock_out: string;
  status: string; late_minutes: number; notes: string;
  employee_name?: string; employee_code?: string; position?: string;
}

interface Employee {
  id: string; full_name: string; employee_code: string; store_id: string; position: string;
}

export default function EmployeeAttendance() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [filterStatus, setFilterStatus] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Today's active (clocked in but not out) count
  const [activeNow, setActiveNow] = useState(0);

  const today = new Date().toISOString().split('T')[0];

  useEffect(() => { fetchEmployees(); }, []);
  useEffect(() => { fetchAttendance(); }, [selectedDate]);

  const fetchEmployees = async () => {
    let data = await db.employees.filter((item: any) => item.is_active === true).toArray();
    let result = data.map(e => ({ id: e.id, full_name: e.full_name, employee_code: e.employee_code, store_id: e.store_id, position: e.position }));
    if (!isAdmin && userProfile?.store_id) {
      result = result.filter(e => e.store_id === userProfile.store_id);
    }
    result.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
    setEmployees(result);
  };

  const fetchAttendance = async () => {
    try {
      setLoading(true);
      setError(null);
      let data = await db.employee_attendance
        .where('attendance_date').equals(selectedDate)
        .toArray();
      if (!isAdmin && userProfile?.store_id) {
        data = data.filter(a => a.store_id === userProfile.store_id);
      }
      data.sort((a, b) => ((b.clock_in || '') > (a.clock_in || '') ? 1 : -1));

      const enriched = data.map(a => {
        const emp = employees.find(e => e.id === a.employee_id);
        return {
          ...a,
          employee_name: emp?.full_name || 'Unknown',
          employee_code: emp?.employee_code || '',
          position: emp?.position || '',
        };
      });
      setAttendance(enriched);

      // Count currently active (clocked in today, no clock out)
      if (selectedDate === today) {
        const active = data.filter(a => a.clock_in && !a.clock_out).length;
        setActiveNow(active);
      } else {
        setActiveNow(0);
      }
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  };

  const isClockedIn = (empId: string) => {
    return attendance.some(a => a.employee_id === empId && a.clock_in && !a.clock_out);
  };

  const getTodayRecord = (empId: string) => {
    return attendance.find(a => a.employee_id === empId);
  };

  const handleClockIn = async (empId?: string) => {
    const employeeId = empId || selectedEmployee;
    if (!employeeId) return;

    try {
      setError(null);
      const emp = employees.find(e => e.id === employeeId);
      const now = new Date();
      const timeStr = now.toISOString();
      const hour = now.getHours();
      const min = now.getMinutes();
      // Late if after 9:00 AM
      const lateMin = (hour > 9 || (hour === 9 && min > 0)) ? ((hour - 9) * 60 + min) : 0;

      // Check if already exists for today
      const existing = await db.employee_attendance
        .where({ employee_id: employeeId, attendance_date: today })
        .first();

      if (existing) {
        await dbUpdate('employee_attendance', existing.id!, {
          clock_in: timeStr,
          status: lateMin > 15 ? 'late' : 'present',
          late_minutes: lateMin,
        });
      } else {
        await dbAdd('employee_attendance', {
          employee_id: employeeId,
          store_id: emp?.store_id || null,
          attendance_date: today,
          clock_in: timeStr,
          status: lateMin > 15 ? 'late' : 'present',
          late_minutes: lateMin,
          recorded_by: userProfile?.id,
        });
      }

      setShowModal(false);
      setSelectedEmployee('');
      fetchAttendance();
    } catch (err: any) { setError(err.message); }
  };

  const handleClockOut = async (empId: string) => {
    try {
      setError(null);
      const record = attendance.find(a => a.employee_id === empId && a.clock_in && !a.clock_out);
      if (!record) return;

      await dbUpdate('employee_attendance', record.id, { clock_out: new Date().toISOString() });
      fetchAttendance();
    } catch (err: any) { setError(err.message); }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      setError(null);
      await dbUpdate('employee_attendance', id, { status });
      fetchAttendance();
    } catch (err: any) { setError(err.message); }
  };

  const handleBulkClockIn = async () => {
    // Clock in all employees who don't have a record today
    const missing = employees.filter(e => !getTodayRecord(e.id));
    for (const emp of missing) {
      await handleClockIn(emp.id);
    }
    fetchAttendance();
  };

  const employeesWithStatus = employees.map(e => ({
    ...e,
    record: getTodayRecord(e.id),
    isClockedIn: isClockedIn(e.id),
  }));

  const filtered = employeesWithStatus.filter(e => {
    if (search && !e.full_name.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterStatus === 'present' && (!e.record || e.record.status !== 'present')) return false;
    if (filterStatus === 'absent' && e.record) return false;
    if (filterStatus === 'late' && (!e.record || e.record.status !== 'late')) return false;
    if (filterStatus === 'clocked_in' && !e.isClockedIn) return false;
    if (filterStatus === 'clocked_out' && e.isClockedIn) return false;
    return true;
  });

  // Today's stats from attendance records + employees not recorded = absent
  const presentCount = attendance.filter(a => a.status === 'present').length;
  const lateCount = attendance.filter(a => a.status === 'late').length;
  const recordedCount = attendance.length;
  const absentCount = Math.max(0, employees.length - recordedCount);
  const onLeaveCount = attendance.filter(a => a.status === 'leave' || a.status === 'holiday').length;

  return (
    <div className="space-y-6 p-6" dir="ltr">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Clock className="w-7 h-7 text-indigo-600" />
            Employee Attendance
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Track clock-in/out, late arrivals, absences, and field trips
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleBulkClockIn}
            className="flex items-center gap-2 px-3 py-2 bg-green-600 text-white rounded-xl hover:bg-green-700 text-sm shadow-lg shadow-green-500/25">
            <LogIn className="w-4 h-4" /> Clock In All
          </button>
          <button onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 text-sm shadow-lg shadow-indigo-500/25">
            <Plus className="w-4 h-4" /> Clock In
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}

      {/* Today's Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <div className="bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-xl p-4 text-white">
          <p className="text-indigo-200 text-xs">Total Employees</p>
          <p className="text-2xl font-bold">{employees.length}</p>
        </div>
        <div className="bg-green-50 border border-green-200 rounded-xl p-4">
          <UserCheck className="w-5 h-5 text-green-600 mb-1" />
          <p className="text-2xl font-bold text-green-700">{presentCount}</p>
          <p className="text-xs text-green-600">Present</p>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <UserX className="w-5 h-5 text-red-600 mb-1" />
          <p className="text-2xl font-bold text-red-700">{absentCount}</p>
          <p className="text-xs text-red-600">Absent (no record)</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <UserMinus className="w-5 h-5 text-amber-600 mb-1" />
          <p className="text-2xl font-bold text-amber-700">{lateCount}</p>
          <p className="text-xs text-amber-600">Late</p>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <LogIn className="w-5 h-5 text-blue-600 mb-1" />
          <p className="text-2xl font-bold text-blue-700">{activeNow}</p>
          <p className="text-xs text-blue-600">Active Now</p>
        </div>
        <div className="bg-purple-50 border border-purple-200 rounded-xl p-4">
          <Calendar className="w-5 h-5 text-purple-600 mb-1" />
          <p className="text-sm font-bold text-purple-700">{selectedDate === today ? 'Today' : selectedDate}</p>
          <p className="text-xs text-purple-500">
            {new Date(selectedDate).toLocaleDateString('en-US', { weekday: 'long' })}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="Search employee..."
            value={search} onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
          <option value="">All Employees</option>
          <option value="present">Present</option>
          <option value="absent">Absent</option>
          <option value="late">Late</option>
          <option value="clocked_in">Clocked In (not out)</option>
          <option value="clocked_out">Clocked Out</option>
        </select>
        <button onClick={fetchAttendance} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Employee Attendance Grid */}
      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Employee</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Position</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Clock In</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Clock Out</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Late</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-12 text-slate-400">No employees match your filters</td></tr>
                ) : filtered.map(emp => {
                  const rec = emp.record;
                  const isLate = rec?.status === 'late';
                  const isPresent = rec?.status === 'present' || rec?.status === 'late';
                  const clockedIn = emp.isClockedIn;
                  const clockedOut = rec?.clock_out != null;
                  const noRecord = !rec;

                  return (
                    <tr key={emp.id} className={`hover:bg-slate-50 transition-colors ${
                      noRecord && selectedDate === today ? 'bg-red-50/50' : ''
                    }`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white ${
                            clockedIn ? 'bg-green-500' : clockedOut ? 'bg-slate-400' : 'bg-red-400'
                          }`}>
                            {emp.full_name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-medium text-slate-800">{emp.full_name}</span>
                            <span className="text-xs text-slate-400 block">{emp.employee_code}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600">{emp.position || '-'}</td>
                      <td className="px-4 py-3 text-center">
                        {clockedIn ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                            <LogIn className="w-3 h-3" /> Working
                          </span>
                        ) : clockedOut ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                            <LogOut className="w-3 h-3" /> Done
                          </span>
                        ) : isLate ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                            Late
                          </span>
                        ) : noRecord && selectedDate === today ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                            <UserX className="w-3 h-3" /> Not In
                          </span>
                        ) : noRecord ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                            Absent
                          </span>
                        ) : (
                          <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            rec?.status === 'leave' ? 'bg-purple-100 text-purple-700' :
                            rec?.status === 'holiday' ? 'bg-pink-100 text-pink-700' :
                            rec?.status === 'half_day' ? 'bg-yellow-100 text-yellow-700' :
                            'bg-green-100 text-green-700'
                          }`}>{rec?.status}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600 font-mono">
                        {rec?.clock_in ? new Date(rec.clock_in).toLocaleTimeString() : '-'}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600 font-mono">
                        {rec?.clock_out ? new Date(rec.clock_out).toLocaleTimeString() : '-'}
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-slate-600">
                        {rec?.late_minutes ? <span className="text-amber-600 font-medium">{rec.late_minutes}m</span> : '-'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {selectedDate === today && (
                          clockedIn ? (
                            <button onClick={() => handleClockOut(emp.id)}
                              className="flex items-center gap-1 px-3 py-1.5 bg-red-500 text-white rounded-lg text-xs hover:bg-red-600 transition-colors">
                              <LogOut className="w-3 h-3" /> Clock Out
                            </button>
                          ) : !rec ? (
                            <button onClick={() => handleClockIn(emp.id)}
                              className="flex items-center gap-1 px-3 py-1.5 bg-green-500 text-white rounded-lg text-xs hover:bg-green-600 transition-colors">
                              <LogIn className="w-3 h-3" /> Clock In
                            </button>
                          ) : null
                        )}
                        {selectedDate !== today && isAdmin && rec && (
                          <div className="flex gap-1 justify-center">
                            <button onClick={() => updateStatus(rec.id, 'present')}
                              className={`p-1 rounded ${rec.status === 'present' ? 'bg-green-200' : 'hover:bg-green-100'}`}>
                              <Check className="w-3.5 h-3.5 text-green-600" />
                            </button>
                            <button onClick={() => updateStatus(rec.id, 'absent')}
                              className={`p-1 rounded ${rec.status === 'absent' ? 'bg-red-200' : 'hover:bg-red-100'}`}>
                              <X className="w-3.5 h-3.5 text-red-600" />
                            </button>
                            <button onClick={() => updateStatus(rec.id, 'late')}
                              className={`p-1 rounded ${rec.status === 'late' ? 'bg-amber-200' : 'hover:bg-amber-100'}`}>
                              <Clock className="w-3.5 h-3.5 text-amber-600" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Clock In Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">Clock In Employee</h2>
              <button onClick={() => setShowModal(false)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Employee *</label>
                <select value={selectedEmployee} onChange={e => setSelectedEmployee(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  <option value="">Select Employee</option>
                  {employees.map(e => (
                    <option key={e.id} value={e.id} disabled={isClockedIn(e.id)}>
                      {e.full_name} ({e.employee_code}) {isClockedIn(e.id) ? '- Already clocked in' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="p-3 bg-blue-50 rounded-lg text-sm text-blue-700">
                <p><Clock className="w-4 h-4 inline mr-1" /> Time: {new Date().toLocaleTimeString()}</p>
                <p className="text-xs text-blue-500 mt-1">Date: {today}</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowModal(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700">Cancel</button>
              <button onClick={() => handleClockIn()} disabled={!selectedEmployee}
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 shadow-lg shadow-indigo-500/25">
                <LogIn className="w-4 h-4" /> Clock In
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-green-500 inline-block"></span> Clocked In (Working)</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-slate-400 inline-block"></span> Clocked Out (Done)</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-400 inline-block"></span> Not Clocked In</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-400 inline-block"></span> Late</span>
      </div>
    </div>
  );
}
