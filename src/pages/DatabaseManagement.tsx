import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import DatabaseMigrations from './DatabaseMigrations';
import {
  Database, Download, Upload, Trash2, RotateCcw,
  Package, AlertTriangle, Loader2, FileSpreadsheet,
  RefreshCw, CheckCircle, XCircle, Wrench, Play,
  FileJson, FileCode, TableIcon, Settings, Mail, Send,
  Clock, Calendar, Save
} from 'lucide-react';
import {
getTableStatistics,
exportTableData,
importTableData,
createDatabaseBackup,
resetTransactionData,
downloadBackup,
importJsonFile,
exportToExcel,
exportFullBackupToExcel,
importExcelFile,
exportToCSV,
exportFullBackupToCSV,
importBackupFile,
restoreDatabaseBackup,
applyDatabaseFix,
pruneOldData,
resetFullDatabase
} from '../hooks/useDatabaseManagement';
import { getBackupSchedule, saveBackupSchedule, getBackupEmail, saveBackupEmail as saveBackupEmailService, startBackupScheduler, stopBackupScheduler } from '../services/autoBackup';

interface TableStats {
table_name: string;
row_count: number;
}

// English only text
const t = {
title: 'Database Management',
subtitle: 'Backup, restore, import/export and reset database',
refresh: 'Refresh',
fullBackup: 'Full Backup',
fullBackupDesc: 'Export entire database',
backupFormat: 'Format',
exportTable: 'Export Table',
exportTableDesc: 'Export specific table data',
selectTable: 'Select table...',
exportData: 'Export Data',
importData: 'Import Data',
importDataDesc: 'Import data into table',
selectTarget: 'Select target table...',
importExcel: 'Import Excel',
importJson: 'Import JSON',
importBackup: 'Import Backup',
importBackupDesc: 'Restore from backup file',
resetDatabase: 'Reset Database',
resetWarning: 'Warning: This cannot be undone!',
resetDesc: 'Removes all transaction data but keeps reference data.',
resetData: 'Reset Data',
areYouSure: 'Are you sure?',
yesReset: 'Yes, Reset',
cancel: 'Cancel',
databaseFixes: 'Database Fixes',
fixesDesc: 'Apply known fixes for common issues',
apply: 'Apply',
applying: 'Applying...',
tableStatistics: 'Database Statistics',
tableStatsDesc: 'Current row counts in all tables',
tableName: 'Table Name',
rows: 'Rows',
actions: 'Actions',
export: 'Export',
import: 'Import',
creating: 'Creating...',
importing: 'Importing...',
accessDenied: 'Access Denied',
adminOnly: 'Only administrators can access database management.',
success: 'Success!',
error: 'Error',
backupSuccess: 'Database backup created successfully!',
restoreSuccess: 'Database restored successfully!',
resetSuccess: 'Database reset successfully!',
rowsExported: 'rows exported from',
rowsImported: 'rows imported into',
accessDeniedMessage: 'Access Denied - Admin Only'
};

export default function DatabaseManagement() {
const { userProfile } = useAuth();
const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'super_admin';
const isSuperAdmin = userProfile?.is_super_admin === true || userProfile?.role === 'super_admin';

const [tableStats, setTableStats] = useState<TableStats[]>([]);
const [loadingStats, setLoadingStats] = useState(true);
const [selectedTable, setSelectedTable] = useState<string>('');
const [exportFormat, setExportFormat] = useState<'excel' | 'json' | 'csv'>('excel');
const [backupFormat, setBackupFormat] = useState<'excel' | 'json' | 'csv'>('excel');
const [importFormat, setImportFormat] = useState<'excel' | 'json'>('excel');

// Operation states
const [exportingTable, setExportingTable] = useState<string | null>(null);
const [importingData, setImportingData] = useState(false);
const [creatingBackup, setCreatingBackup] = useState(false);
const [restoringBackup, setRestoringBackup] = useState(false);
const [resettingDb, setResettingDb] = useState(false);
const [showResetConfirm, setShowResetConfirm] = useState(false);
const [resetTarget, setResetTarget] = useState<'local' | 'remote' | 'both'>('local');
const [pruningData, setPruningData] = useState(false);

// Messages
const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

// Backup email
const [backupEmail, setBackupEmail] = useState('');
const [loadingBackupEmail, setLoadingBackupEmail] = useState(true);
const [savingBackupEmail, setSavingBackupEmail] = useState(false);
const [backupEmailSaved, setBackupEmailSaved] = useState(false);

// Auto backup schedule
const [backupSchedule, setBackupSchedule] = useState({ enabled: false, frequency: 'daily' as const, time: '02:00' });
const [loadingSchedule, setLoadingSchedule] = useState(true);
const [savingSchedule, setSavingSchedule] = useState(false);
const [scheduleSaved, setScheduleSaved] = useState(false);

// Fix states
const [applyingFix, setApplyingFix] = useState(false);
const [selectedFix, setSelectedFix] = useState('');
const [activeTab, setActiveTab] = useState<'management' | 'migrations'>('management');

const fetchBackupEmail = async () => {
  setLoadingBackupEmail(true);
  try {
    const email = await getBackupEmail();
    setBackupEmail(email);
  } catch (err) {
    console.error('Error fetching backup email:', err);
  } finally {
    setLoadingBackupEmail(false);
  }
};

const saveBackupEmail = async () => {
  setSavingBackupEmail(true);
  setBackupEmailSaved(false);
  try {
    await saveBackupEmailService(backupEmail);
    setBackupEmailSaved(true);
    setTimeout(() => setBackupEmailSaved(false), 3000);
  } catch (err: any) {
    console.error('Error saving backup email:', err);
    alert('Error saving backup email: ' + err.message);
  } finally {
    setSavingBackupEmail(false);
  }
};

const fetchBackupSchedule = async () => {
  setLoadingSchedule(true);
  try {
    const schedule = await getBackupSchedule();
    setBackupSchedule({ enabled: schedule.enabled, frequency: schedule.frequency, time: schedule.time });
  } catch (err) {
    console.error('Error fetching backup schedule:', err);
  } finally {
    setLoadingSchedule(false);
  }
};

const handleSaveSchedule = async () => {
  setSavingSchedule(true);
  setScheduleSaved(false);
  try {
    const current = await getBackupSchedule();
    const newSchedule = { ...current, ...backupSchedule };
    await saveBackupSchedule(newSchedule);
    startBackupScheduler(newSchedule);
    setScheduleSaved(true);
    setTimeout(() => setScheduleSaved(false), 3000);
  } catch (err: any) {
    console.error('Error saving schedule:', err);
    alert('Error saving schedule: ' + err.message);
  } finally {
    setSavingSchedule(false);
  }
};

const fetchTableStats = async () => {
setLoadingStats(true);
try {
const stats = await getTableStatistics();
const mappedStats = stats.map((s: { table_name: string; row_count?: number }) => ({
table_name: s.table_name,
row_count: s.row_count ?? 0
}));
setTableStats(mappedStats);
} catch (err: any) {
console.error('Error fetching table stats:', err);
setMessage({ type: 'error', text: 'Failed to load table statistics' });
} finally {
setLoadingStats(false);
}
};

useEffect(() => {
if (isAdmin) {
fetchTableStats();
fetchBackupEmail();
fetchBackupSchedule();
getBackupSchedule().then(s => startBackupScheduler(s));
}
return () => stopBackupScheduler();
}, [isAdmin]);

const handleExportTable = async (tableName: string) => {
setExportingTable(tableName);
setMessage(null);
try {
const result = await exportTableData(tableName);
if (result.success && result.data) {
if (exportFormat === 'excel') {
exportToExcel(result.data, tableName);
} else if (exportFormat === 'json') {
downloadBackup({ success: true, backup_data: result.data as any }, `${tableName}-export`);
} else {
exportToCSV(result.data, tableName);
}
setMessage({ type: 'success', text: `${result.row_count} ${t.rowsExported} ${tableName}` });
} else {
setMessage({ type: 'error', text: result.error || 'Export failed' });
}
} catch (err: any) {
console.error('Export error:', err);
setMessage({ type: 'error', text: 'Failed to export table data' });
} finally {
setExportingTable(null);
}
};

const handleCreateBackup = async () => {
setCreatingBackup(true);
setMessage(null);
try {
const backup = await createDatabaseBackup();
if (backup.success && backup.backup_data) {
if (backupFormat === 'excel') {
exportFullBackupToExcel(backup.backup_data);
} else if (backupFormat === 'json') {
downloadBackup(backup);
} else {
exportFullBackupToCSV(backup.backup_data);
}
setMessage({ type: 'success', text: t.backupSuccess });
} else {
setMessage({ type: 'error', text: backup.error || 'Backup failed' });
}
} catch (err: any) {
console.error('Backup error:', err);
setMessage({ type: 'error', text: 'Failed to create database backup' });
} finally {
setCreatingBackup(false);
}
};

const handleRestoreBackup = async () => {
setRestoringBackup(true);
setMessage(null);
try {
const backupData = await importBackupFile();
const result = await restoreDatabaseBackup(backupData);
if (result.success) {
setMessage({ type: 'success', text: t.restoreSuccess });
fetchTableStats();
} else {
setMessage({ type: 'error', text: result.message });
}
} catch (err: any) {
console.error('Restore error:', err);
setMessage({ type: 'error', text: err.message || 'Failed to restore backup' });
} finally {
setRestoringBackup(false);
}
};

const handleImportData = async () => {
setImportingData(true);
setMessage(null);
try {
let data: unknown[];
if (importFormat === 'excel') {
data = await importExcelFile();
} else {
data = await importJsonFile();
}

if (!selectedTable) {
setMessage({ type: 'error', text: 'Please select a table to import data into' });
setImportingData(false);
return;
}

if (Array.isArray(data)) {
const result = await importTableData(selectedTable, data, true);
if (result.success) {
setMessage({ type: 'success', text: `${result.rows_imported} ${t.rowsImported} ${selectedTable}` });
fetchTableStats();
} else {
setMessage({ type: 'error', text: result.error || 'Import failed' });
}
} else {
setMessage({ type: 'error', text: 'Invalid file format - expected an array of objects' });
}
} catch (err: any) {
console.error('Import error:', err);
setMessage({ type: 'error', text: err.message || 'Failed to import data' });
} finally {
setImportingData(false);
}
};

const handleResetDatabase = async () => {
setResettingDb(true);
setMessage(null);
setShowResetConfirm(false);
try {
const result = await resetFullDatabase(resetTarget);
if (result.success) {
setMessage({ type: 'success', text: result.message || t.resetSuccess });
} else {
setMessage({ type: 'error', text: result.error || 'Reset failed' });
}
fetchTableStats();
} catch (err: any) {
console.error('Reset error:', err);
setMessage({ type: 'error', text: 'Failed to reset database: ' + (err.message || 'Unknown error') });
} finally {
setResettingDb(false);
}
};

const handlePruneData = async () => {
setPruningData(true);
setMessage(null);
try {
  const result = await pruneOldData(6);
  if (result.success) {
    setMessage({ type: 'success', text: result.message });
    fetchTableStats();
  } else {
    setMessage({ type: 'error', text: result.message || 'Pruning failed' });
  }
} catch (err: any) {
  console.error('Prune error:', err);
  setMessage({ type: 'error', text: 'Failed to prune data' });
} finally {
  setPruningData(false);
}
};

// Available database fixes
const availableFixes = [
{ id: 'fix_all_sales_issues', name: 'Fix All Sales Issues', description: 'Fix stores invoice columns, products bulk pricing columns, and sales function' },
{ id: 'fix_database_reset', name: 'Fix Database Reset Function', description: 'Update reset_transaction_data to include Products, Customers, and Transfers' },
{ id: 'fix_stores_invoice_columns', name: 'Fix Stores Invoice Columns', description: 'Add missing invoice prefix and counter columns to stores table' },
{ id: 'fix_products_bulk_columns', name: 'Fix Products Bulk Pricing', description: 'Add bulk_price and min_qty_for_discount columns to products' },
{ id: 'fix_process_sale_function', name: 'Fix Sales Function', description: 'Update process_sale_with_accounting to handle missing columns' }
];

const handleApplyFix = async () => {
if (!selectedFix) return;
setApplyingFix(true);
setMessage(null);
try {
const result = await applyDatabaseFix(selectedFix);
if (result.success) {
setMessage({ type: 'success', text: result.message || 'Fix applied successfully!' });
} else {
setMessage({ type: 'error', text: result.message || 'Fix failed' });
}
} catch (err: any) {
console.error('Fix error:', err);
setMessage({ type: 'error', text: err.message || 'Failed to apply fix' });
} finally {
setApplyingFix(false);
}
};

// importTableData is imported from useDatabaseManagement hook

const downloadBackup = (backupData: any, filename?: string) => {
const timestamp = new Date().toISOString().slice(0, 10);
const defaultFilename = filename || `erp-backup-${timestamp}.json`;

const blob = new Blob([JSON.stringify(backupData.backup_data || backupData, null, 2)], {
type: 'application/json'
});

const url = URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = url;
link.download = filename || defaultFilename;
document.body.appendChild(link);
link.click();
document.body.removeChild(link);
URL.revokeObjectURL(url);
};

if (!isAdmin) {
return (
<div className="p-6">
<div className="max-w-4xl mx-auto text-center py-12">
<Database className="w-12 h-12 text-gray-300 mx-auto mb-4" />
<h2 className="text-xl font-bold text-gray-900">{t.accessDenied}</h2>
<p className="text-gray-500 mt-2">{t.adminOnly}</p>
</div>
</div>
);
}

return (
<div className="p-6 space-y-6">
{/* Tab Navigation */}
<div className="border-b border-slate-200">
  <nav className="flex gap-6">
    <button
      onClick={() => setActiveTab('management')}
      className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
        activeTab === 'management'
          ? 'border-primary-600 text-primary-600'
          : 'border-transparent text-gray-500 hover:text-gray-700'
      }`}
    >
      {t.title}
    </button>
    <button
      onClick={() => setActiveTab('migrations')}
      className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
        activeTab === 'migrations'
          ? 'border-primary-600 text-primary-600'
          : 'border-transparent text-gray-500 hover:text-gray-700'
      }`}
    >
      Database Migrations
    </button>
  </nav>
</div>

{activeTab === 'migrations' ? (
  <DatabaseMigrations />
) : (
<>
{/* Header */}
<div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
<div>
<h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
<Database className="w-8 h-8 text-primary-600" />
{t.title}
</h1>
<p className="text-gray-500 mt-1">{t.subtitle}</p>
</div>
<div className="flex gap-2 items-center">
<button
onClick={fetchTableStats}
disabled={loadingStats}
className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors"
>
<RefreshCw className={`w-4 h-4 ${loadingStats ? 'animate-spin' : ''}`} />
{t.refresh}
</button>
</div>
</div>

{/* Message */}
{message && (
<div className={`p-4 rounded-xl flex items-center gap-3 ${
message.type === 'success'
? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
: 'bg-red-50 text-red-800 border border-red-200'
}`}>
{message.type === 'success' ? (
<CheckCircle className="w-5 h-5" />
) : (
<XCircle className="w-5 h-5" />
)}
{message.text}
</div>
)}

{/* Action Cards */}
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
{/* Full Backup */}
<div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
<div className="flex items-center gap-3 mb-3">
<div className="p-2 bg-blue-100 rounded-lg">
<Download className="w-5 h-5 text-blue-600" />
</div>
<h3 className="font-semibold text-gray-900">{t.fullBackup}</h3>
</div>
<p className="text-sm text-gray-500 mb-3">{t.fullBackupDesc}</p>
<select
value={backupFormat}
onChange={e => setBackupFormat(e.target.value as any)}
className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm mb-3 bg-white"
>
<option value="excel">Excel (.xlsx)</option>
<option value="json">JSON (.json)</option>
<option value="csv">CSV (.csv)</option>
</select>
<button
onClick={handleCreateBackup}
disabled={creatingBackup}
className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors font-medium"
>
{creatingBackup ? (
<>
<Loader2 className="w-4 h-4 animate-spin" />
{t.creating}
</>
) : (
<>
<Download className="w-4 h-4" />
{t.fullBackup}
</>
)}
        </button>
          {backupEmail && (
            <button
              onClick={async () => {
                const backup = await createDatabaseBackup();
                if (backup.success) {
                  const subject = encodeURIComponent(`Database Backup - ${new Date().toLocaleDateString()}`);
                  const body = encodeURIComponent(
                    `Hi,\n\nPlease find the attached database backup file.\n\n` +
                    `Backup Date: ${new Date().toLocaleString()}\n` +
                    `Status: Success\n\n` +
                    `Please download the backup from the system and attach it to this email.\n\n` +
                    `Best regards,\nERP System`
                  );
                  window.open(`mailto:${backupEmail}?subject=${subject}&body=${body}`, '_blank');
                }
              }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium mt-2"
            >
              <Send className="w-4 h-4" />
              Send to Email ({backupEmail})
            </button>
          )}
        </div>

        {/* Export Table */}
<div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
<div className="flex items-center gap-3 mb-3">
<div className="p-2 bg-green-100 rounded-lg">
<Package className="w-5 h-5 text-green-600" />
</div>
<h3 className="font-semibold text-gray-900">{t.exportTable}</h3>
</div>
<p className="text-sm text-gray-500 mb-3">{t.exportTableDesc}</p>
<select
value={selectedTable}
onChange={e => setSelectedTable(e.target.value)}
className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm mb-3 bg-white"
>
<option value="">{t.selectTable}</option>
{tableStats.map(table => (
<option key={table.table_name} value={table.table_name}>
{table.table_name} ({table.row_count} {t.rows})
</option>
))}
</select>
<div className="flex gap-2 mb-3">
<select
value={exportFormat}
onChange={e => setExportFormat(e.target.value as any)}
className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
>
<option value="excel">Excel</option>
<option value="json">JSON</option>
<option value="csv">CSV</option>
</select>
<button
onClick={() => handleExportTable(selectedTable)}
disabled={!selectedTable || exportingTable !== null}
className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors font-medium"
>
{exportingTable ? (
<>
<Loader2 className="w-4 h-4 animate-spin" />
{t.creating}
</>
) : (
<>
<Download className="w-4 h-4" />
{t.exportData}
</>
)}
</button>
</div>
</div>

{/* Import Data */}
<div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
<div className="flex items-center gap-3 mb-3">
<div className="p-2 bg-purple-100 rounded-lg">
<Upload className="w-5 h-5 text-purple-600" />
</div>
<h3 className="font-semibold text-gray-900">{t.importData}</h3>
</div>
<p className="text-sm text-gray-500 mb-3">{t.importDataDesc}</p>
<select
value={selectedTable}
onChange={e => setSelectedTable(e.target.value)}
className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm mb-3 bg-white"
>
<option value="">{t.selectTarget}</option>
{tableStats.map(table => (
<option key={table.table_name} value={table.table_name}>
{table.table_name}
</option>
))}
</select>
<div className="flex gap-2 mb-3">
<select
value={importFormat}
onChange={e => setImportFormat(e.target.value as any)}
className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
>
<option value="excel">Excel</option>
<option value="json">JSON</option>
</select>
<button
onClick={handleImportData}
disabled={importingData || !selectedTable}
className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors font-medium"
>
{importingData ? (
<>
<Loader2 className="w-4 h-4 animate-spin" />
{t.importing}
</>
) : (
<>
<Upload className="w-4 h-4" />
{t.import}
</>
)}
</button>
</div>
</div>

{/* Restore Backup */}
<div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
<div className="flex items-center gap-3 mb-3">
<div className="p-2 bg-cyan-100 rounded-lg">
<FileCode className="w-5 h-5 text-cyan-600" />
</div>
<h3 className="font-semibold text-gray-900">{t.importBackup}</h3>
</div>
<p className="text-sm text-gray-500 mb-3">{t.importBackupDesc}</p>
<button
onClick={handleRestoreBackup}
disabled={restoringBackup}
className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-cyan-600 text-white rounded-lg hover:bg-cyan-700 disabled:opacity-50 transition-colors font-medium"
>
{restoringBackup ? (
<>
<Loader2 className="w-4 h-4 animate-spin" />
{t.importing}
</>
) : (
<>
<FileCode className="w-4 h-4" />
{t.importBackup}
</>
)}
</button>
</div>

{/* Reset Database */}
<div className="bg-white rounded-xl shadow-sm border-2 border-red-200 p-5">
<div className="flex items-center gap-3 mb-3">
<div className="p-2 bg-red-100 rounded-lg">
<RotateCcw className="w-5 h-5 text-red-600" />
</div>
<h3 className="font-semibold text-gray-900">{t.resetDatabase}</h3>
</div>
<p className="text-sm text-red-600 mb-1">{t.resetWarning}</p>
<p className="text-xs text-gray-500 mb-3">{t.resetDesc}</p>

<div className="mb-4 space-y-2">
  <label className="block text-sm font-medium text-gray-700">Target Database</label>
  <select 
    value={resetTarget}
    onChange={(e) => setResetTarget(e.target.value as any)}
    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
  >
    <option value="local">Local Database Only (This Device)</option>
    {isSuperAdmin && (
      <>
        <option value="remote">Remote Database Only (Supabase) - DANGER</option>
        <option value="both">Both Local & Remote (Complete Wipe) - DANGER</option>
      </>
    )}
  </select>
</div>

{!showResetConfirm ? (
<button
onClick={() => setShowResetConfirm(true)}
className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium"
>
<Trash2 className="w-4 h-4" />
{t.resetData}
</button>
) : (
<div className="space-y-2">
<div className="flex items-center gap-2 p-2 bg-red-100 rounded-lg">
<AlertTriangle className="w-4 h-4 text-red-600" />
<span className="text-xs font-medium text-red-800">{t.areYouSure}</span>
</div>
<div className="flex gap-2">
<button
onClick={handleResetDatabase}
disabled={resettingDb}
className="flex-1 flex items-center justify-center gap-1 px-2 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 text-sm font-medium"
>
{resettingDb ? <Loader2 className="w-3 h-3 animate-spin" /> : t.yesReset}
</button>
<button
onClick={() => setShowResetConfirm(false)}
className="flex-1 px-2 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-sm"
>
{t.cancel}
</button>
</div>
</div>
)}
        </div>

        {/* Data Pruning */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-amber-100 rounded-lg">
              <Trash2 className="w-5 h-5 text-amber-600" />
            </div>
            <h3 className="font-semibold text-gray-900">Prune Old Data</h3>
          </div>
          <p className="text-sm text-gray-500 mb-3">Delete local synced transaction data older than 6 months to free up space. Data remains safe on Supabase.</p>
          <button
            onClick={handlePruneData}
            disabled={pruningData}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors font-medium"
          >
            {pruningData ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Pruning...
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" />
                Prune Old Records
              </>
            )}
          </button>
        </div>
        </div>

        {/* Auto Backup Schedule */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-purple-100 rounded-lg">
              <Clock className="w-5 h-5 text-purple-600" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">Auto Backup Schedule</h3>
              <p className="text-sm text-gray-500">Configure automatic database backups</p>
            </div>
          </div>
          <div className="space-y-4">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={backupSchedule.enabled}
                onChange={e => setBackupSchedule({ ...backupSchedule, enabled: e.target.checked })}
                className="w-5 h-5 text-purple-600 rounded"
              />
              <span className="text-sm font-medium text-gray-700">Enable automatic backups</span>
            </label>

            {backupSchedule.enabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 ml-8">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Frequency</label>
                  <select
                    value={backupSchedule.frequency}
                    onChange={e => setBackupSchedule({ ...backupSchedule, frequency: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Time</label>
                  <input
                    type="time"
                    value={backupSchedule.time}
                    onChange={e => setBackupSchedule({ ...backupSchedule, time: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                onClick={handleSaveSchedule}
                disabled={savingSchedule}
                className="flex items-center gap-2 px-4 py-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-700 disabled:opacity-50 transition-colors"
              >
                {savingSchedule ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save Schedule
              </button>
              {scheduleSaved && (
                <span className="flex items-center gap-1 text-emerald-600 text-sm font-medium">
                  <CheckCircle className="w-4 h-4" />
                  Saved
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Backup Email Configuration */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-indigo-100 rounded-lg">
              <Mail className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">Backup Notification Email</h3>
              <p className="text-sm text-gray-500">Email to receive automatic backup notifications</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <input
                type="email"
                value={backupEmail}
                onChange={e => setBackupEmail(e.target.value)}
                placeholder="Enter email for backup notifications"
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              onClick={saveBackupEmail}
              disabled={savingBackupEmail || !backupEmail}
              className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {savingBackupEmail ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Save Email
            </button>
            {backupEmailSaved && (
              <span className="flex items-center gap-1 text-emerald-600 text-sm font-medium">
                <CheckCircle className="w-4 h-4" />
                Saved
              </span>
            )}
          </div>
        </div>

        {/* Database Fixes Section */}
<div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
<div className="flex items-center gap-3 mb-4">
<div className="p-2 bg-amber-100 rounded-lg">
<Wrench className="w-5 h-5 text-amber-600" />
</div>
<div>
<h3 className="font-semibold text-gray-900">{t.databaseFixes}</h3>
<p className="text-sm text-gray-500">{t.fixesDesc}</p>
</div>
</div>

<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
{availableFixes.map(fix => (
<div key={fix.id} className="border border-slate-200 rounded-lg p-4 hover:bg-slate-50 transition-colors">
<div className="flex items-start justify-between">
<div className="flex-1">
<h4 className="font-medium text-gray-900">{fix.name}</h4>
<p className="text-sm text-gray-500 mt-1">{fix.description}</p>
</div>
<button
onClick={() => {
setSelectedFix(fix.id);
handleApplyFix();
}}
disabled={applyingFix}
className="ml-3 flex items-center gap-1 px-3 py-1.5 bg-amber-600 text-white text-sm rounded-lg hover:bg-amber-700 disabled:opacity-50"
>
<Play className="w-3 h-3" />
{t.apply}
</button>
</div>
</div>
))}
</div>

{selectedFix && applyingFix && (
<div className="mt-4 flex items-center gap-2 text-amber-600">
<Loader2 className="w-4 h-4 animate-spin" />
<span className="text-sm">{t.applying}</span>
</div>
)}
</div>

{/* Table Statistics */}
<div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
<div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
<h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
<TableIcon className="w-5 h-5" />
{t.tableStatistics}
</h2>
<p className="text-sm text-gray-500">{t.tableStatsDesc}</p>
</div>

{loadingStats ? (
<div className="flex items-center justify-center p-12">
<Loader2 className="w-8 h-8 animate-spin text-primary-600" />
</div>
) : (
<div className="overflow-x-auto">
<table className="w-full">
<thead>
<tr className="border-b border-slate-200">
<th className="text-left py-3 px-6 font-semibold text-gray-700">{t.tableName}</th>
<th className="text-right py-3 px-6 font-semibold text-gray-700">{t.rows}</th>
<th className="text-center py-3 px-6 font-semibold text-gray-700">{t.actions}</th>
</tr>
</thead>
<tbody>
{tableStats.map(table => (
<tr key={table.table_name} className="border-b border-slate-100 hover:bg-slate-50">
<td className="py-3 px-6 font-medium text-gray-900">{table.table_name}</td>
<td className="py-3 px-6 text-right text-gray-600">{table.row_count.toLocaleString()}</td>
<td className="py-3 px-6 text-center">
<div className="flex items-center justify-center gap-2">
<button
onClick={() => handleExportTable(table.table_name)}
disabled={exportingTable !== null}
className="text-blue-600 hover:text-blue-800 text-sm font-medium disabled:opacity-50"
>
{t.export}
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
</>
)}
</div>
);
}
