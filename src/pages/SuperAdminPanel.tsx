import { useState, useEffect } from 'react';
import { supabase, getCurrentConfig, storeConfig, testDatabaseConnection, clearStoredConfig, DatabaseConfig } from '../supabaseClient';
import { licenseSupabase } from '../supabaseLicenseClient';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { initializeDatabase, testServiceRoleConnection } from '../services/dbInitializer';
import type { InitProgress, UserToCreate } from '../services/dbInitializer';
import {
  Shield, Database, Settings, Wifi, Eye, EyeOff,
  Save, Loader2, CheckCircle, XCircle, AlertCircle,
  RefreshCw, Copy, Download, Server, Users, Trash2,
  FileCode, Upload, Clock, Activity, Key, Smartphone,
  Ban, ToggleLeft, ToggleRight, Search, Plus, List, Cloud
} from 'lucide-react';

export default function SuperAdminPanel() {
  const { userProfile } = useAuth();
  const isSuperAdmin = userProfile?.is_super_admin === true;

  const [activeTab, setActiveTab] = useState<'database' | 'clone' | 'users' | 'settings' | 'licenses' | 'init'>('database');

  const [dbConfig, setDbConfig] = useState<DatabaseConfig>({
    url: '', anonKey: '',
  });
  const [showAnonKey, setShowAnonKey] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [savingDbConfig, setSavingDbConfig] = useState(false);

  const [cloneSql, setCloneSql] = useState('');
  const [cloneLoading, setCloneLoading] = useState(false);
  const [cloneStatus, setCloneStatus] = useState<string | null>(null);
  const [cloneType, setCloneType] = useState<'structure' | 'full'>('full');

  const [inactivityTimeout, setInactivityTimeout] = useState(0);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsMessage, setSettingsMessage] = useState<{ success: boolean; text: string } | null>(null);

  useEffect(() => {
    const saved = getCurrentConfig();
    setDbConfig({
      url: saved?.url || import.meta.env.VITE_SUPABASE_URL || '',
      anonKey: saved?.anonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    });
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const setting = await db.global_settings.get('inactivity_timeout');
        setInactivityTimeout((setting?.value as number) || 0);
      } catch { /* noop */ }
      setSettingsLoading(false);
    })();
  }, []);

  const handleSaveSettings = async () => {
    try {
      await db.global_settings.put({ key: 'inactivity_timeout', value: inactivityTimeout });
      setSettingsMessage({ success: true, text: 'Settings saved successfully.' });
      setTimeout(() => setSettingsMessage(null), 3000);
    } catch (err: any) {
      setSettingsMessage({ success: false, text: err.message || 'Failed to save settings' });
    }
  };

  const fetchCloneHistory = async () => {
    // Placeholder for clone history
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionStatus(null);
    try {
      const { url, anonKey } = dbConfig;
      if (!url || !anonKey) {
        setConnectionStatus({ success: false, message: 'Please fill in both URL and Anon Key' });
        return;
      }
      const result = await testDatabaseConnection(url, anonKey);
      setConnectionStatus(result);
    } catch (err: any) {
      setConnectionStatus({ success: false, message: err.message || 'Connection failed' });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSaveDbConfig = () => {
    if (!dbConfig.url || !dbConfig.anonKey) {
      setConnectionStatus({ success: false, message: 'URL and Anon Key are required' });
      return;
    }
    setSavingDbConfig(true);
    try {
      storeConfig(dbConfig);
      setConnectionStatus({ success: true, message: 'Configuration saved! Refresh page to apply.' });
    } catch (err: any) {
      setConnectionStatus({ success: false, message: err.message || 'Failed to save configuration' });
    } finally {
      setSavingDbConfig(false);
    }
  };

  const handleResetDbConfig = () => {
    clearStoredConfig();
    setDbConfig({
      url: import.meta.env.VITE_SUPABASE_URL || '',
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    });
    setConnectionStatus({ success: true, message: 'Reset to default. Refresh to apply.' });
  };

  const handleGenerateClone = async () => {
    setCloneLoading(true);
    setCloneStatus(null);
    try {
      const db = (await import('../db/database')).db;
      const allTableNames = db.tables.map(t => t.name);
      let output: string;

      if (cloneType === 'structure') {
        const schemaInfo = allTableNames.map(name => {
          const table = db.tables.find(t => t.name === name);
          return {
            table: name,
            primaryKey: table?.schema.primKey,
            indexes: table?.schema.indexes?.map(i => i.keyPath),
          };
        });
        output = JSON.stringify(schemaInfo, null, 2);
      } else {
        const fullData: Record<string, unknown[]> = {};
        for (const name of allTableNames) {
          const table = db.tables.find(t => t.name === name);
          if (table) {
            try { fullData[name] = await table.toArray(); } catch { fullData[name] = []; }
          }
        }
        output = JSON.stringify(fullData, null, 2);
      }

      setCloneSql(output);
      setCloneStatus(`Clone generated successfully (${output.length.toLocaleString()} chars)`);
    } catch (err: any) {
      setCloneStatus(`Error: ${err.message}`);
    } finally {
      setCloneLoading(false);
    }
  };

  const handleDownloadClone = () => {
    if (!cloneSql) return;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const blob = new Blob([cloneSql], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `erp-database-clone-${timestamp}.sql`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
  };

  if (!isSuperAdmin) {
    return (
      <div className="p-6">
        <div className="max-w-2xl mx-auto text-center py-12">
          <Shield className="w-16 h-16 text-red-300 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900">Access Denied</h2>
          <p className="text-gray-500 mt-2">This area is restricted to Super Administrators only.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Shield className="w-8 h-8 text-red-600" />
            Super Admin Panel
          </h1>
          <p className="text-gray-500 mt-1">System administration, database cloning & configuration</p>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 bg-red-50 border border-red-200 rounded-xl">
          <Activity className="w-4 h-4 text-red-600" />
          <span className="text-sm font-semibold text-red-700">Super Admin</span>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="border-b border-slate-200">
        <nav className="flex gap-6 overflow-x-auto">
          <button onClick={() => setActiveTab('database')}
            className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'database' ? 'border-red-600 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            <Database className="w-4 h-4 inline mr-1" />DB Connection
          </button>
          <button onClick={() => setActiveTab('clone')}
            className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'clone' ? 'border-red-600 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            <Copy className="w-4 h-4 inline mr-1" />Clone Database
          </button>
          <button onClick={() => setActiveTab('users')}
            className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'users' ? 'border-red-600 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            <Users className="w-4 h-4 inline mr-1" />Super Admins
          </button>
          <button onClick={() => setActiveTab('settings')}
            className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'settings' ? 'border-red-600 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            <Settings className="w-4 h-4 inline mr-1" />System Settings
          </button>
          <button onClick={() => setActiveTab('licenses')}
            className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'licenses' ? 'border-red-600 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            <Key className="w-4 h-4 inline mr-1" />Licenses
          </button>
          <button onClick={() => setActiveTab('init')}
            className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'init' ? 'border-red-600 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            <Database className="w-4 h-4 inline mr-1" />Initialize DB
          </button>
        </nav>
      </div>

      {/* Tab: Database Connection */}
      {activeTab === 'database' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-red-50">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Wifi className="w-5 h-5 text-red-600" />
              Database Connection Configuration
            </h2>
            <p className="text-sm text-gray-500">Only Super Admin can modify database connection settings</p>
          </div>

          <div className="p-6 space-y-4">
            {connectionStatus && (
              <div className={`p-4 rounded-xl flex items-center gap-3 ${
                connectionStatus.success
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}>
                {connectionStatus.success ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                <span className="text-sm font-medium">{connectionStatus.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Supabase URL</label>
                <input type="url" value={dbConfig.url}
                  onChange={e => setDbConfig({ ...dbConfig, url: e.target.value })}
                  placeholder="https://xxxxx.supabase.co"
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Anon Key</label>
                <div className="relative">
                  <input type={showAnonKey ? 'text' : 'password'} value={dbConfig.anonKey}
                    onChange={e => setDbConfig({ ...dbConfig, anonKey: e.target.value })}
                    placeholder="eyJhbGciOiJIUzI1NiIs..."
                    className="w-full px-4 py-2.5 pr-10 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500" />
                  <button type="button" onClick={() => setShowAnonKey(!showAnonKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showAnonKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button onClick={handleTestConnection} disabled={testingConnection}
                className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium disabled:opacity-50">
                {testingConnection ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Test Connection
              </button>
              <button onClick={handleSaveDbConfig} disabled={savingDbConfig}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium disabled:opacity-50">
                <Save className="w-4 h-4" />
                Save Configuration
              </button>
              <button onClick={handleResetDbConfig}
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 text-gray-700 rounded-lg hover:bg-slate-50 transition-colors text-sm font-medium">
                <RefreshCw className="w-4 h-4" />
                Reset to Default
              </button>
            </div>

            <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5" />
                <div className="text-sm text-amber-800">
                  <p className="font-semibold">Important</p>
                  <p>After saving the configuration, you need to refresh the page for changes to take effect.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Clone Database */}
      {activeTab === 'clone' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-indigo-50">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <Copy className="w-5 h-5 text-indigo-600" />
                Database Clone Tool
              </h2>
              <p className="text-sm text-gray-500">Generate SQL script to recreate the database structure</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap gap-4 items-center">
                <div className="flex items-center gap-3">
                  <label className="text-sm font-medium text-gray-700">Clone type:</label>
                  <select value={cloneType} onChange={e => setCloneType(e.target.value as any)}
                    className="px-3 py-2 border border-slate-200 rounded-lg text-sm">
                    <option value="full">Full (Data + Structure)</option>
                    <option value="structure">Structure Only</option>
                  </select>
                </div>
              </div>

              <button onClick={handleGenerateClone} disabled={cloneLoading}
                className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium disabled:opacity-50">
                {cloneLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCode className="w-4 h-4" />}
                {cloneLoading ? 'Generating...' : 'Generate Clone Script'}
              </button>

              {cloneStatus && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800 flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" />
                  {cloneStatus}
                </div>
              )}

              {cloneSql && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <button onClick={handleDownloadClone}
                      className="inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm">
                      <Download className="w-4 h-4" />
                      Download SQL
                    </button>
                    <button onClick={() => { navigator.clipboard.writeText(cloneSql); }}
                      className="inline-flex items-center gap-2 px-3 py-1.5 border border-slate-200 text-gray-700 rounded-lg hover:bg-slate-50 transition-colors text-sm">
                      <Copy className="w-4 h-4" />
                      Copy to Clipboard
                    </button>
                  </div>
                  <textarea value={cloneSql} readOnly rows={15}
                    className="w-full p-4 border border-slate-200 rounded-xl text-xs font-mono bg-slate-50" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Super Admins */}
      {activeTab === 'users' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Users className="w-5 h-5" />
              Super Admin Management
            </h2>
            <p className="text-sm text-gray-500">View super administrator accounts</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Email</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Role</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-6 py-4 text-sm text-gray-900" colSpan={3}>
                    <div className="flex items-center gap-2 text-gray-400">
                      <Server className="w-4 h-4" />
                      <span>Super admin list is managed through the database</span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50">
            <p className="text-xs text-gray-500">
              To promote a user to Super Admin, use the SQL console in Supabase to run the promote function.
            </p>
          </div>
        </div>
      )}

      {/* Tab: System Settings */}
      {activeTab === 'settings' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Settings className="w-5 h-5" />
              System Settings
            </h2>
            <p className="text-sm text-gray-500">Global ERP system configuration</p>
          </div>
          <div className="p-6 space-y-6">
            {settingsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Clock className="w-4 h-4 inline mr-1" />
                    Inactivity Auto-Logout (minutes)
                  </label>
                  <p className="text-xs text-gray-500 mb-3">
                    Automatically log out users after they are inactive for the specified duration. Set to 0 to disable.
                  </p>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min="0"
                      max="1440"
                      value={inactivityTimeout}
                      onChange={(e) => setInactivityTimeout(Math.max(0, parseInt(e.target.value) || 0))}
                      className="w-32 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500"
                    />
                    <span className="text-sm text-gray-500">minutes (0 = disabled)</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={handleSaveSettings}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium"
                  >
                    <Save className="w-4 h-4" />
                    Save Settings
                  </button>
                  {settingsMessage && (
                    <span className={`text-sm flex items-center gap-1 ${
                      settingsMessage.success ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {settingsMessage.success ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                      {settingsMessage.text}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab: Initialize Database */}
      {activeTab === 'init' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-blue-50">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-600" />
              Initialize Customer Database
            </h2>
            <p className="text-sm text-gray-500">
              Create the full ERP schema on a new Supabase project. Requires a Service Role Key.
            </p>
          </div>
          <div className="p-6 space-y-6">
            <InitDatabaseForm />
          </div>
        </div>
      )}

      {/* Tab: Licenses Management */}
      {activeTab === 'licenses' && (
        <LicensesManagementPanel />
      )}
    </div>
  );
}

interface LicenseRecord {
  id: string;
  license_key: string;
  customer_name: string;
  customer_email: string | null;
  max_devices: number;
  expiry_date: string | null;
  is_active: boolean;
  is_revoked: boolean;
  created_at: string;
  devices?: DeviceRecord[];
}

interface DeviceRecord {
  id: string;
  device_fingerprint: string;
  device_name: string | null;
  platform: string | null;
  last_seen_at: string | null;
  is_revoked: boolean;
  activated_at: string;
}

function LicensesManagementPanel() {
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [expandedLicense, setExpandedLicense] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    customer_name: '',
    customer_email: '',
    max_devices: 3,
    expiry_days: 365,
    db_url: '',
    db_anon_key: '',
  });
  const [showDbAnonKey, setShowDbAnonKey] = useState(false);
  const [editDbLicense, setEditDbLicense] = useState<string | null>(null);
  const [editDbUrl, setEditDbUrl] = useState('');
  const [editDbAnonKey, setEditDbAnonKey] = useState('');
  const [showEditDbAnonKey, setShowEditDbAnonKey] = useState(false);
  const [savingDbConfig, setSavingDbConfig] = useState(false);
  const [dbConfigResult, setDbConfigResult] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createResult, setCreateResult] = useState<string | null>(null);

  const fetchLicenses = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await licenseSupabase.rpc('admin_list_licenses');
      if (error) throw error;
      const result = data as any;
      if (!result?.success) throw new Error(result?.error || 'Failed to load licenses');
      setLicenses(result.data || []);
    } catch (e: any) {
      setError(e.message || 'Failed to load licenses');
    } finally {
      setLoading(false);
    }
  };

  const fetchDevices = async (licenseId: string): Promise<DeviceRecord[]> => {
    try {
      const { data, error } = await licenseSupabase.rpc('admin_list_devices', { p_license_id: licenseId });
      if (error) throw error;
      const result = data as any;
      return result?.data || [];
    } catch {
      return [];
    }
  };

  useEffect(() => {
    fetchLicenses();
  }, []);

  const handleExpandLicense = async (licenseId: string) => {
    if (expandedLicense === licenseId) {
      setExpandedLicense(null);
      return;
    }
    setExpandedLicense(licenseId);
    const devices = await fetchDevices(licenseId);
    setLicenses(prev => prev.map(l => l.id === licenseId ? { ...l, devices } : l));
  };

  const handleCreateLicense = async () => {
    if (!createForm.customer_name.trim()) {
      setCreateResult('Customer name is required');
      return;
    }
    setCreating(true);
    setCreateResult(null);
    try {
      const dbConfig = (createForm.db_url && createForm.db_anon_key)
        ? { url: createForm.db_url, anonKey: createForm.db_anon_key }
        : null;
      const { data, error } = await licenseSupabase.rpc('admin_create_license', {
        p_customer_name: createForm.customer_name.trim(),
        p_customer_email: createForm.customer_email.trim() || null,
        p_max_devices: createForm.max_devices,
        p_expiry_days: createForm.expiry_days,
        p_db_config: dbConfig,
      });
      if (error) throw error;
      const result = data as any;
      if (!result?.success) throw new Error(result?.error || 'Failed to create license');
      setCreateResult(`License created: ${result.license_key}`);
      setShowCreateForm(false);
      setCreateForm({ customer_name: '', customer_email: '', max_devices: 3, expiry_days: 365, db_url: '', db_anon_key: '' });
      fetchLicenses();
    } catch (e: any) {
      setCreateResult(`Error: ${e.message}`);
    } finally {
      setCreating(false);
    }
  };

  const handleOpenEditDb = (license: any) => {
    const dbConfig = license.db_config as { url?: string; anonKey?: string } | null;
    setEditDbLicense(license.id);
    setEditDbUrl(dbConfig?.url || '');
    setEditDbAnonKey(dbConfig?.anonKey || '');
    setDbConfigResult(null);
  };

  const handleSaveEditDb = async () => {
    if (!editDbLicense) return;
    setSavingDbConfig(true);
    setDbConfigResult(null);
    try {
      const dbConfig = editDbUrl && editDbAnonKey ? { url: editDbUrl, anonKey: editDbAnonKey } : null;
      const { data, error } = await licenseSupabase.rpc('admin_update_license', {
        p_license_id: editDbLicense,
        p_db_config: dbConfig,
      });
      if (error) throw error;
      const result = data as any;
      if (!result?.success) throw new Error(result?.error || 'Failed to update');
      setDbConfigResult('Database config updated successfully');
      setEditDbLicense(null);
      fetchLicenses();
    } catch (e: any) {
      setDbConfigResult(`Error: ${e.message}`);
    } finally {
      setSavingDbConfig(false);
    }
  };

  const handleToggleRevoke = async (licenseId: string, currentlyRevoked: boolean) => {
    try {
      const { error } = await licenseSupabase.rpc(
        currentlyRevoked ? 'unrevoke_license' : 'revoke_license',
        { p_license_key: licenses.find(l => l.id === licenseId)?.license_key }
      );
      if (error) throw error;
      fetchLicenses();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleToggleDeviceRevoke = async (deviceId: string, currentlyRevoked: boolean) => {
    try {
      const { error } = await licenseSupabase.rpc('revoke_device', {
        p_device_id: deviceId,
        p_revoke: !currentlyRevoked,
      });
      if (error) throw error;
      if (expandedLicense) {
        const devices = await fetchDevices(expandedLicense);
        setLicenses(prev => prev.map(l => l.id === expandedLicense ? { ...l, devices } : l));
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const filteredLicenses = licenses.filter(l =>
    l.customer_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    l.license_key.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (l.customer_email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-4">
      {/* Header + Search */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-amber-50">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <Key className="w-5 h-5 text-amber-600" />
                License Management
              </h2>
              <p className="text-sm text-gray-500">Create and manage software licenses</p>
            </div>
            <button onClick={() => setShowCreateForm(!showCreateForm)}
              className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-xl hover:bg-amber-700 transition-colors">
              <Plus className="w-4 h-4" />
              {showCreateForm ? 'Cancel' : 'New License'}
            </button>
          </div>
        </div>

        {/* Create Form */}
        {showCreateForm && (
          <div className="p-6 border-b border-slate-200 bg-amber-50/50">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Customer Name *</label>
                <input type="text" value={createForm.customer_name}
                  onChange={e => setCreateForm({ ...createForm, customer_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Customer Email</label>
                <input type="email" value={createForm.customer_email}
                  onChange={e => setCreateForm({ ...createForm, customer_email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Max Devices</label>
                <input type="number" min={1} max={100} value={createForm.max_devices}
                  onChange={e => setCreateForm({ ...createForm, max_devices: parseInt(e.target.value) || 1 })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Expiry (days)</label>
                <input type="number" min={1} max={3650} value={createForm.expiry_days}
                  onChange={e => setCreateForm({ ...createForm, expiry_days: parseInt(e.target.value) || 365 })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Customer DB URL</label>
                <input type="url" value={createForm.db_url}
                  onChange={e => setCreateForm({ ...createForm, db_url: e.target.value })}
                  placeholder="https://xxxxx.supabase.co"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Customer Anon Key</label>
                <div className="relative">
                  <input type={showDbAnonKey ? 'text' : 'password'} value={createForm.db_anon_key}
                    onChange={e => setCreateForm({ ...createForm, db_anon_key: e.target.value })}
                    placeholder="eyJhbGciOiJIUzI1NiIs..."
                    className="w-full px-3 py-2 pr-10 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500" />
                  <button type="button" onClick={() => setShowDbAnonKey(!showDbAnonKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showDbAnonKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={handleCreateLicense} disabled={creating || !createForm.customer_name.trim()}
                className="flex items-center justify-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors">
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
                {creating ? 'Creating...' : 'Generate License'}
              </button>
              {createResult && (
                <span className={`text-sm flex items-center gap-1 ${
                  createResult.startsWith('Error') ? 'text-red-700' : 'text-emerald-700'
                }`}>
                  {createResult.startsWith('Error') ? <XCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                  {createResult}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Search */}
        <div className="px-6 py-3 border-b border-slate-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by customer name, license key, or email..."
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
          </div>
        </div>

        {/* License List */}
        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-amber-500 mx-auto" />
            <p className="mt-3 text-gray-500">Loading licenses...</p>
          </div>
        ) : error ? (
          <div className="p-6 text-center">
            <XCircle className="w-8 h-8 text-red-400 mx-auto" />
            <p className="mt-2 text-red-600">{error}</p>
            <button onClick={fetchLicenses} className="mt-3 text-sm text-amber-600 hover:underline">Retry</button>
          </div>
        ) : filteredLicenses.length === 0 ? (
          <div className="p-12 text-center">
            <Key className="w-12 h-12 text-gray-300 mx-auto" />
            <p className="mt-3 text-gray-500 font-medium">No licenses found</p>
            <p className="text-sm text-gray-400 mt-1">{searchQuery ? 'Try a different search' : 'Create your first license to get started'}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredLicenses.map(license => (
              <div key={license.id}>
                <div className="px-6 py-4 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3">
                        <h3 className="font-semibold text-gray-900 truncate">{license.customer_name}</h3>
                        {license.is_revoked ? (
                          <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-red-100 text-red-700">Revoked</span>
                        ) : !license.is_active ? (
                          <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600">Inactive</span>
                        ) : (
                          <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-700">Active</span>
                        )}
                        {(license as any).db_config ? (
                          <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-blue-100 text-blue-700 flex items-center gap-1">
                            <Database className="w-3 h-3" />DB
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-400 flex items-center gap-1">
                            <Database className="w-3 h-3" />Default
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-4 mt-1 text-sm text-gray-500">
                        <span className="font-mono text-xs">{license.license_key}</span>
                        {license.customer_email && <span>{license.customer_email}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 ml-4">
                      <div className="text-right text-sm">
                        <div className="text-gray-700 font-medium">{license.devices?.length || 0}/{license.max_devices}</div>
                        <div className="text-gray-400 text-xs">devices</div>
                      </div>
                      <div className="text-right text-sm mr-2">
                        <div className="text-gray-700">
                          {license.expiry_date ? new Date(license.expiry_date).toLocaleDateString() : 'No expiry'}
                        </div>
                        <div className="text-gray-400 text-xs">expiry</div>
                      </div>
                      <button onClick={() => handleOpenEditDb(license)}
                        className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit database config">
                        <Database className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleExpandLicense(license.id)}
                        className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-slate-100 rounded-lg transition-colors"
                        title="View devices">
                        <Smartphone className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleToggleRevoke(license.id, license.is_revoked)}
                        className={`p-1.5 rounded-lg transition-colors ${
                          license.is_revoked
                            ? 'text-gray-400 hover:text-emerald-600 hover:bg-emerald-50'
                            : 'text-gray-400 hover:text-red-600 hover:bg-red-50'
                        }`}
                        title={license.is_revoked ? 'Restore license' : 'Revoke license'}>
                        {license.is_revoked ? <ToggleRight className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Edit DB Config */}
                {editDbLicense === license.id && (
                  <div className="px-6 pb-4 bg-blue-50 border-t border-blue-100">
                    <div className="pt-3 space-y-3">
                      <h4 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                        <Database className="w-4 h-4 text-blue-600" />
                        Edit Database Configuration
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">DB URL</label>
                          <input type="url" value={editDbUrl}
                            onChange={e => setEditDbUrl(e.target.value)}
                            placeholder="https://xxxxx.supabase.co"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">Anon Key</label>
                          <div className="relative">
                            <input type={showEditDbAnonKey ? 'text' : 'password'} value={editDbAnonKey}
                              onChange={e => setEditDbAnonKey(e.target.value)}
                              placeholder="eyJhbGciOiJIUzI1NiIs..."
                              className="w-full px-3 py-2 pr-10 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                            <button type="button" onClick={() => setShowEditDbAnonKey(!showEditDbAnonKey)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                              {showEditDbAnonKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <button onClick={handleSaveEditDb} disabled={savingDbConfig}
                          className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors text-sm">
                          {savingDbConfig ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                          Save
                        </button>
                        <button onClick={() => setEditDbLicense(null)}
                          className="px-3 py-1.5 border border-slate-200 text-gray-600 rounded-lg hover:bg-slate-50 transition-colors text-sm">
                          Cancel
                        </button>
                        {dbConfigResult && (
                          <span className={`text-sm flex items-center gap-1 ${
                            dbConfigResult.startsWith('Error') ? 'text-red-600' : 'text-emerald-600'
                          }`}>
                            {dbConfigResult.startsWith('Error') ? <XCircle className="w-3 h-3" /> : <CheckCircle className="w-3 h-3" />}
                            {dbConfigResult}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Expanded: Devices */}
                {expandedLicense === license.id && (
                  <div className="px-6 pb-4 bg-slate-50">
                    <div className="border-t border-slate-200 pt-3">
                      <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                        <Smartphone className="w-4 h-4" />
                        Registered Devices ({license.devices?.length || 0})
                      </h4>
                      {!license.devices || license.devices.length === 0 ? (
                        <p className="text-sm text-gray-400 py-3 text-center">No devices registered yet</p>
                      ) : (
                        <div className="space-y-2">
                          {license.devices.map(device => (
                            <div key={device.id} className="flex items-center justify-between bg-white p-3 rounded-lg border border-slate-200">
                              <div className="flex items-center gap-3 min-w-0">
                                <Smartphone className={`w-4 h-4 ${device.is_revoked ? 'text-red-400' : 'text-gray-400'}`} />
                                <div>
                                  <div className="text-sm font-medium text-gray-900 truncate">
                                    {device.device_name || device.device_fingerprint.substring(0, 16) + '...'}
                                  </div>
                                  <div className="text-xs text-gray-400 font-mono">
                                    {device.device_fingerprint.substring(0, 24)}...
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-4 text-xs text-gray-500">
                                <span>{device.platform || 'unknown'}</span>
                                <span>Last: {device.last_seen_at ? new Date(device.last_seen_at).toLocaleDateString() : 'never'}</span>
                                <button onClick={() => handleToggleDeviceRevoke(device.id, device.is_revoked)}
                                  className={`px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                                    device.is_revoked
                                      ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                      : 'bg-red-100 text-red-700 hover:bg-red-200'
                                  }`}>
                                  {device.is_revoked ? 'Restore' : 'Revoke'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function InitDatabaseForm() {
  const [form, setForm] = useState({ url: '', serviceRoleKey: '', showKey: false });
  const [users, setUsers] = useState({
    superAdmin: { enabled: true, email: 'abdallah@selim.com', password: 'Abdo200910' },
    admin: { enabled: true, email: 'admin@selim.com', password: '123456' },
  });
  const [progress, setProgress] = useState<InitProgress | null>(null);
  const [result, setResult] = useState<{ success: boolean; error?: string } | null>(null);
  const [initLoading, setInitLoading] = useState(false);
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; error?: string; version?: string } | null>(null);

  const handleTest = async () => {
    if (!form.url || !form.serviceRoleKey) return;
    setTestLoading(true);
    setTestResult(null);
    try {
      const res = await testServiceRoleConnection(form.url, form.serviceRoleKey);
      setTestResult(res);
    } catch (e: any) {
      setTestResult({ success: false, error: e.message });
    }
    setTestLoading(false);
  };

  const handleInit = async () => {
    if (!form.url || !form.serviceRoleKey) return;
    setInitLoading(true);
    setResult(null);
    setProgress({ stage: 'starting', message: 'Starting initialization...', percent: 0 });

    const usersToCreate: UserToCreate[] = [];
    if (users.superAdmin.enabled) {
      usersToCreate.push({ email: users.superAdmin.email, password: users.superAdmin.password, role: 'super_admin', fullName: 'Super Admin' });
    }
    if (users.admin.enabled) {
      usersToCreate.push({ email: users.admin.email, password: users.admin.password, role: 'admin', fullName: 'Admin User' });
    }

    try {
      const res = await initializeDatabase(form.url, form.serviceRoleKey, usersToCreate.length > 0 ? usersToCreate : undefined, (p) => {
        setProgress({ ...p });
      });
      setResult(res);
    } catch (e: any) {
      setResult({ success: false, error: e.message });
    }
    setInitLoading(false);
  };

  const handleDownloadSql = () => {
    const a = document.createElement('a');
    a.href = '/schemas/erp-complete-schema.sql';
    a.download = 'erp-complete-schema.sql';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const isValid = form.url.startsWith('https://') && form.serviceRoleKey.length > 20;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Supabase URL</label>
          <input type="url" value={form.url}
            onChange={e => setForm({ ...form, url: e.target.value })}
            placeholder="https://xxxxx.supabase.co"
            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Service Role Key</label>
          <div className="relative">
            <input type={form.showKey ? 'text' : 'password'} value={form.serviceRoleKey}
              onChange={e => setForm({ ...form, serviceRoleKey: e.target.value })}
              placeholder="eyJhbGciOiJIUzI1NiIs..."
              className="w-full px-4 py-2.5 pr-10 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <button type="button" onClick={() => setForm({ ...form, showKey: !form.showKey })}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
              {form.showKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Users to create */}
      <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-xl">
        <div className="flex items-center gap-2 mb-3">
          <Users className="w-5 h-5 text-indigo-600" />
          <h3 className="font-semibold text-indigo-800">Create Users After Schema</h3>
        </div>
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <input type="checkbox" checked={users.superAdmin.enabled}
              onChange={e => setUsers({ ...users, superAdmin: { ...users.superAdmin, enabled: e.target.checked } })}
              className="mt-1" />
            <div className="flex-1">
              <label className="text-sm font-medium text-indigo-800">Super Admin</label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <input type="email" value={users.superAdmin.email}
                  onChange={e => setUsers({ ...users, superAdmin: { ...users.superAdmin, email: e.target.value } })}
                  className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  placeholder="super@admin.com" />
                <input type="password" value={users.superAdmin.password}
                  onChange={e => setUsers({ ...users, superAdmin: { ...users.superAdmin, password: e.target.value } })}
                  className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  placeholder="password" />
              </div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <input type="checkbox" checked={users.admin.enabled}
              onChange={e => setUsers({ ...users, admin: { ...users.admin, enabled: e.target.checked } })}
              className="mt-1" />
            <div className="flex-1">
              <label className="text-sm font-medium text-indigo-800">Admin User</label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <input type="email" value={users.admin.email}
                  onChange={e => setUsers({ ...users, admin: { ...users.admin, email: e.target.value } })}
                  className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  placeholder="admin@company.com" />
                <input type="password" value={users.admin.password}
                  onChange={e => setUsers({ ...users, admin: { ...users.admin, password: e.target.value } })}
                  className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  placeholder="password" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={handleTest} disabled={!isValid || testLoading}
          className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 disabled:opacity-50 transition-colors">
          {testLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Test Connection
        </button>
        <button onClick={handleInit} disabled={!isValid || initLoading}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors">
          {initLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
          {initLoading ? 'Initializing...' : 'Initialize Schema & Users'}
        </button>
        <button onClick={handleDownloadSql}
          className="flex items-center gap-2 px-4 py-2.5 border border-slate-200 text-slate-700 rounded-xl hover:bg-slate-50 transition-colors">
          <Download className="w-4 h-4" />
          Download SQL File
        </button>
      </div>

      {testResult && (
        <div className={`p-4 rounded-xl flex items-center gap-3 ${
          testResult.success
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            : 'bg-red-50 text-red-800 border border-red-200'
        }`}>
          {testResult.success ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
          <div>
            <p className="font-medium">{testResult.success ? 'Connected' : 'Connection failed'}</p>
            {testResult.version && <p className="text-sm">{testResult.version}</p>}
            {testResult.error && <p className="text-sm">{testResult.error}</p>}
          </div>
        </div>
      )}

      {progress && progress.percent > 0 && progress.percent < 100 && (
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-blue-800">{progress.message}</span>
            <span className="text-sm text-blue-600">{progress.percent}%</span>
          </div>
          <div className="w-full bg-blue-200 rounded-full h-2">
            <div className="bg-blue-600 h-2 rounded-full transition-all" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}

      {result && (
        <div className={`p-4 rounded-xl flex items-center gap-3 ${
          result.success
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            : 'bg-red-50 text-red-800 border border-red-200'
        }`}>
          {result.success ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
          <div>
            <p className="font-medium">{result.success ? 'Database initialized!' : 'Initialization failed'}</p>
            {result.error && <p className="text-sm">{result.error}</p>}
          </div>
        </div>
      )}

      <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
        <div className="flex items-start gap-2">
          <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
          <div className="text-sm text-amber-800 space-y-2">
            <p className="font-semibold">Requirements:</p>
            <ol className="list-decimal ml-4 space-y-1">
              <li>Enable the <strong>/sql</strong> endpoint in Supabase Dashboard &rarr; Settings &rarr; API &rarr; <strong>Add this app's origin</strong> to CORS allowed origins (e.g., <code>http://localhost:5173</code>)</li>
              <li>The Service Role Key has full access to your database. Never share it with end users or include it in the app build.</li>
              <li>After initialization, use the <strong>Anon Key</strong> for the customer's license configuration.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}