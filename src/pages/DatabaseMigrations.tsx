import { useState, useEffect } from 'react';
import { migrationManager } from '../hooks/useMigrationManager';
import {
  Database, RefreshCw, CheckCircle, XCircle, Clock,
  ChevronDown, ChevronRight, Loader2, AlertTriangle,
  Download, Upload, Code, Check, ArrowDown
} from 'lucide-react';

interface MigrationStatus {
  applied: number;
  pending: number;
  rolled_back: number;
  current_version: {
    major: number;
    minor: number;
    patch: number;
    version: string;
    last_migration: string | null;
    pending_migrations: number;
  };
}

interface MigrationRecord {
  migration_name: string;
  migration_version: string;
  applied_at: string;
  checksum: string;
  status?: string;
}

export default function DatabaseMigrations() {
  const [status, setStatus] = useState<MigrationStatus | null>(null);
  const [history, setHistory] = useState<MigrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    message: string;
    applied_count?: number;
  } | null>(null);
  const [expanded, setExpanded] = useState(false);

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const [statusData, historyData] = await Promise.all([
        migrationManager.getMigrationStatus(),
        migrationManager.getMigrationHistory()
      ]);
      setStatus(statusData);
      setHistory(historyData);
    } catch (err) {
      console.error('Error fetching migration status:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleRunMigrations = async () => {
    setRunning(true);
    setResult(null);
    try {
      const res = await migrationManager.runPendingMigrations();
      setResult({
        success: res.success,
        message: res.message,
        applied_count: res.applied_count
      });
      await fetchStatus();
    } catch (err: any) {
      setResult({
        success: false,
        message: err.message || 'Migration failed'
      });
    } finally {
      setRunning(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary-100 rounded-lg">
            <Database className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Database Migrations</h2>
            <p className="text-sm text-gray-500">
              Current Version: {status?.current_version?.version || 'Unknown'}
            </p>
          </div>
        </div>

        <button
          onClick={handleRunMigrations}
          disabled={running || (status?.pending || 0) === 0}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Running...
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4" />
              Run Pending Migrations
            </>
          )}
        </button>
      </div>

      {/* Result Message */}
      {result && (
        <div className={`p-4 rounded-xl flex items-center gap-3 ${
          result.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
        }`}>
          {result.success ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
          <div>
            <p className="font-medium">{result.message}</p>
            {result.applied_count !== undefined && result.applied_count > 0 && (
              <p className="text-sm">Applied {result.applied_count} migration(s)</p>
            )}
          </div>
        </div>
      )}

      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Applied</p>
              <p className="text-2xl font-bold text-emerald-600">{status?.applied || 0}</p>
            </div>
            <CheckCircle className="w-8 h-8 text-emerald-100" />
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Pending</p>
              <p className="text-2xl font-bold text-amber-600">{status?.pending || 0}</p>
            </div>
            <Clock className="w-8 h-8 text-amber-100" />
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Rolled Back</p>
              <p className="text-2xl font-bold text-slate-400">{status?.rolled_back || 0}</p>
            </div>
            <XCircle className="w-8 h-8 text-slate-100" />
          </div>
        </div>
      </div>

      {/* Last Migration */}
      {status?.current_version?.last_migration && (
        <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
          <p className="text-sm text-gray-500">Last Applied Migration</p>
          <p className="font-semibold text-gray-900">{status.current_version.last_migration}</p>
        </div>
      )}

      {/* Migration History */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Code className="w-5 h-5 text-slate-400" />
            <span className="font-semibold text-gray-900">Migration History</span>
          </div>
          {expanded ? (
            <ChevronDown className="w-5 h-5 text-slate-400" />
          ) : (
            <ChevronRight className="w-5 h-5 text-slate-400" />
          )}
        </button>

        {expanded && (
          <div className="border-t border-slate-200">
            {history.length === 0 ? (
              <div className="p-6 text-center text-gray-500">
                No migrations applied yet
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr>
                      <th className="text-left py-3 px-6 text-xs font-semibold text-gray-500 uppercase">Migration</th>
                      <th className="text-left py-3 px-6 text-xs font-semibold text-gray-500 uppercase">Version</th>
                      <th className="text-left py-3 px-6 text-xs font-semibold text-gray-500 uppercase">Applied At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.map((record, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-3 px-6 font-medium text-gray-900">{record.migration_name}</td>
                        <td className="py-3 px-6 text-gray-600">{record.migration_version}</td>
                        <td className="py-3 px-6 text-gray-500 text-sm">
                          {new Date(record.applied_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Info Box */}
      <div className="bg-blue-50 rounded-xl p-4 border border-blue-200">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-blue-600 mt-0.5" />
          <div className="text-sm text-blue-800">
            <p className="font-semibold">About Database Migrations</p>
            <p className="mt-1">
              Migrations automatically apply database schema changes. The system tracks which migrations
              have been applied and only runs pending ones. This ensures your database stays in sync with
              the application code.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}