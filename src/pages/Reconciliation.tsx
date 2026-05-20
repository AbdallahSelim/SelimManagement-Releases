import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { 
  Search, Filter, Download, CheckCircle, XCircle, AlertTriangle, 
  Loader2, Calendar, Building2, User, DollarSign, RefreshCw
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

interface ReconciliationRecord {
  id: string;
  reconciliation_date: string;
  branch_name: string;
  cashier_name: string;
  system_amount: number;
  actual_amount: number;
  difference: number;
  difference_percentage: number;
  status: string;
  notes: string;
}

export default function Reconciliation() {
  const [records, setRecords] = useState<ReconciliationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    dateFrom: new Date().toISOString().split('T')[0],
    dateTo: new Date().toISOString().split('T')[0],
    branchId: '',
    status: ''
  });

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'reconciled':
      case 'approved':
        return 'bg-emerald-100 text-emerald-700';
      case 'discrepancy':
      case 'pending_review':
        return 'bg-red-100 text-red-700';
      case 'pending':
        return 'bg-amber-100 text-amber-700';
      case 'adjusted':
        return 'bg-blue-100 text-blue-700';
      default:
        return 'bg-gray-100 text-gray-700';
    }
  };

  const fetchRecords = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // Fetch directly from sales and calculate reconciliation
      let salesData = await db.sales
        .filter(record => !record.deleted_at)
        .filter(record => record.created_at >= filters.dateFrom + 'T00:00:00')
        .filter(record => record.created_at <= filters.dateTo + 'T23:59:59')
        .filter(record => record.status === 'completed')
        .toArray();

      // Group by date and calculate totals
      const groupedByDate: Record<string, any> = {};
      salesData.forEach((sale: any) => {
        const dateKey = new Date(sale.created_at).toISOString().split('T')[0];
        if (!groupedByDate[dateKey]) {
          groupedByDate[dateKey] = {
            reconciliation_date: dateKey,
            system_amount: 0,
            actual_amount: 0,
            difference: 0
          };
        }
        
        // System amount is the total from sales
        groupedByDate[dateKey].system_amount += sale.total_amount || 0;
        
        // For now, actual = system (no variance input)
        groupedByDate[dateKey].actual_amount += sale.paid_amount || sale.total_amount || 0;
      });

      // Calculate differences
      const records = Object.values(groupedByDate).map((r: any) => ({
        id: r.reconciliation_date,
        reconciliation_date: r.reconciliation_date,
        branch_name: 'All Branches',
        cashier_name: 'All Cashiers',
        system_amount: r.system_amount,
        actual_amount: r.actual_amount,
        difference: r.system_amount - r.actual_amount,
        difference_percentage: r.system_amount > 0 ? ((r.system_amount - r.actual_amount) / r.system_amount) * 100 : 0,
        status: Math.abs(r.system_amount - r.actual_amount) < 1 ? 'reconciled' : 'discrepancy',
        notes: ''
      }));

      setRecords(records);
    } catch (err: any) {
      console.error('Error:', err?.message || err);
      setError('Failed to load data');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, [filters]);

  const totals = records.reduce((acc, record) => ({
    system: acc.system + record.system_amount,
    actual: acc.actual + record.actual_amount,
    difference: acc.difference + record.difference
  }), { system: 0, actual: 0, difference: 0 });

  if (loading && records.length === 0) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <Loader2 className="w-12 h-12 animate-spin text-indigo-600 mx-auto" />
            <p className="mt-4 text-gray-500 font-medium">Loading reconciliation data...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <RefreshCw className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Daily Reconciliation</h1>
            <p className="text-sm text-gray-500">Track daily collections and variances</p>
          </div>
        </div>
        <button onClick={fetchRecords} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      <div className="glass rounded-xl p-4 mb-6">
        <div className="flex flex-wrap gap-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-500" />
            <input type="date" value={filters.dateFrom} onChange={(e) => setFilters({...filters, dateFrom: e.target.value})} className="px-3 py-2 border rounded-lg" />
            <span className="text-gray-500">to</span>
            <input type="date" value={filters.dateTo} onChange={(e) => setFilters({...filters, dateTo: e.target.value})} className="px-3 py-2 border rounded-lg" />
          </div>
          <select value={filters.status} onChange={(e) => setFilters({...filters, status: e.target.value})} className="px-3 py-2 border rounded-lg">
            <option value="">All Status</option>
            <option value="pending">Pending</option>
            <option value="reconciled">Reconciled</option>
            <option value="discrepancy">Discrepancy</option>
            <option value="approved">Approved</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg mb-6">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="glass rounded-xl p-5">
          <p className="text-sm text-gray-500">System Total</p>
          <p className="text-2xl font-bold">{formatCurrency(totals.system)}</p>
        </div>
        <div className="glass rounded-xl p-5">
          <p className="text-sm text-gray-500">Actual Total</p>
          <p className="text-2xl font-bold">{formatCurrency(totals.actual)}</p>
        </div>
        <div className="glass rounded-xl p-5">
          <p className="text-sm text-gray-500">Difference</p>
          <p className={`text-2xl font-bold ${totals.difference === 0 ? 'text-green-600' : 'text-red-600'}`}>
            {formatCurrency(totals.difference)}
          </p>
        </div>
      </div>

      <div className="glass rounded-xl overflow-hidden">
        {records.length === 0 ? (
          <div className="p-12 text-center">
            <RefreshCw className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-semibold">No Records Found</h3>
            <p className="text-gray-500">No reconciliation records match your filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Branch</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Cashier</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">System</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Actual</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Difference</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {records.map((record) => (
                  <tr key={record.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">{new Date(record.reconciliation_date).toLocaleDateString()}</td>
                    <td className="px-4 py-3">{record.branch_name}</td>
                    <td className="px-4 py-3">{record.cashier_name}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatCurrency(record.system_amount)}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatCurrency(record.actual_amount)}</td>
                    <td className={`px-4 py-3 text-right font-mono font-semibold ${record.difference === 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {formatCurrency(record.difference)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(record.status)}`}>
                        {record.status}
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
  );
}
