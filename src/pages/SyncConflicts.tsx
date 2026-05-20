import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { AlertCircle, RefreshCw, CheckCircle, XCircle, Search, Database, Loader2 } from 'lucide-react';
import { useDatabase } from '../db/provider';

interface ConflictItem {
  table: string;
  id: string;
  data: any;
}

export default function SyncConflicts() {
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState<string | null>(null);
  const { forceSync, syncStatus } = useDatabase();
  const [searchTerm, setSearchTerm] = useState('');

  const fetchConflicts = async () => {
    setLoading(true);
    try {
      const allConflicts: ConflictItem[] = [];
      const tables = db.tables.map(t => t.name);

      for (const tableName of tables) {
        const table = db.tables.find(t => t.name === tableName);
        if (table) {
          const tableConflicts = await table.filter((item: any) => item.sync_status === 'conflict').toArray();
          tableConflicts.forEach((data: any) => {
            allConflicts.push({ table: tableName, id: data.id, data });
          });
        }
      }
      setConflicts(allConflicts);
    } catch (err) {
      console.error('Error fetching conflicts:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConflicts();
  }, [syncStatus.lastSyncTime]); // Refresh when sync completes

  const handleResolve = async (conflict: ConflictItem, resolution: 'force_local' | 'revert_to_server') => {
    setResolving(conflict.id);
    try {
      const table = db.tables.find(t => t.name === conflict.table);
      if (!table) throw new Error('Table not found');

      if (resolution === 'force_local') {
        // Change status to pending_update so uploader tries again
        await table.update(conflict.id, { sync_status: 'pending_update' });
        // Enqueue it
        await db.syncQueue.add({
          table: conflict.table,
          operation: 'UPDATE',
          entity_id: conflict.id,
          data: conflict.data,
          filter: { id: conflict.id },
          created_at: Date.now(),
          retries: 0
        });
      } else {
        // Delete local copy, it will be downloaded again by downloader
        await table.delete(conflict.id);
      }
      
      // Force sync to apply changes
      await forceSync();
      await fetchConflicts();
    } catch (err) {
      console.error('Resolution failed:', err);
      alert('Resolution failed. Please try again.');
    } finally {
      setResolving(null);
    }
  };

  const filteredConflicts = conflicts.filter(c => 
    c.table.toLowerCase().includes(searchTerm.toLowerCase()) || 
    c.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
    JSON.stringify(c.data).toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <AlertCircle className="w-8 h-8 text-amber-600" />
            Sync Conflicts
          </h1>
          <p className="text-gray-500 mt-1">Review and resolve data synchronization conflicts</p>
        </div>
        <button 
          onClick={fetchConflicts}
          disabled={loading || syncStatus.isSyncing}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading || syncStatus.isSyncing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input 
              type="text" 
              placeholder="Search conflicts by table, ID or content..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
            <p className="text-gray-500 mt-4">Loading conflicts...</p>
          </div>
        ) : filteredConflicts.length === 0 ? (
          <div className="p-12 text-center">
            <CheckCircle className="w-12 h-12 text-emerald-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900">All Clear!</h3>
            <p className="text-gray-500 mt-1">No sync conflicts found across any tables.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Table</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Record ID</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Local Data Preview</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Resolution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredConflicts.map((conflict, index) => (
                  <tr key={`${conflict.table}-${conflict.id}-${index}`} className="hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-xs font-medium uppercase tracking-wider">
                        <Database className="w-3 h-3" />
                        {conflict.table}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-mono text-sm text-gray-500">
                      {conflict.id.substring(0, 8)}...
                    </td>
                    <td className="px-6 py-4">
                      <div className="max-w-md truncate text-sm text-gray-600 font-mono bg-slate-100 p-2 rounded">
                        {JSON.stringify(conflict.data).substring(0, 80)}...
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleResolve(conflict, 'revert_to_server')}
                          disabled={resolving === conflict.id}
                          className="px-3 py-1.5 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors flex items-center gap-1"
                        >
                          <XCircle className="w-4 h-4" />
                          Discard Local
                        </button>
                        <button
                          onClick={() => handleResolve(conflict, 'force_local')}
                          disabled={resolving === conflict.id}
                          className="px-3 py-1.5 text-sm font-medium text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors flex items-center gap-1"
                        >
                          {resolving === conflict.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                          Force Upload
                        </button>
                      </div>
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
