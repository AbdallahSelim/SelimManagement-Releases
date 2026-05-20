import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { getCurrentConfig, storeConfig, testDatabaseConnection, clearStoredConfig, DatabaseConfig } from '../supabaseClient';
import { useAuth } from '../context/AuthContext';
import {
  Settings, Building2, Phone, Mail, FileText, Printer,
  Save, Loader2, CheckCircle, Upload, Image, Database,
  Wifi, Eye, EyeOff, AlertCircle, RefreshCw, XCircle
} from 'lucide-react';

interface CompanySettings {
  id?: string;
  company_name: string;
  company_address: string;
  company_phone: string;
  company_email: string;
  company_tax_number: string;
  receipt_footer: string;
  default_print_format: 'normal' | 'thermal';
  logo_url: string;
}

export default function SettingsPage() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'super_admin';
  const isSuperAdmin = userProfile?.is_super_admin === true;

  const [settings, setSettings] = useState<CompanySettings>({
    id: '',
    company_name: 'My Company',
    company_address: '',
    company_phone: '',
    company_email: '',
    company_tax_number: '',
    receipt_footer: 'Thank you for your business!',
    default_print_format: 'normal',
    logo_url: '',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [dbConfig, setDbConfig] = useState<DatabaseConfig>({
    url: '',
    anonKey: '',
  });
  const [showAnonKey, setShowAnonKey] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [savingDbConfig, setSavingDbConfig] = useState(false);

  const fetchSettings = async () => {
    try {
      const data = await db.company_settings.limit(1).first() as any;

      if (data) {
        setSettings(data);
      }
    } catch (err) {
      console.error('Error fetching settings:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
    const currentConfig = getCurrentConfig();
    setDbConfig(currentConfig);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      const existingData = await db.company_settings.limit(1).first() as any;

      if (existingData) {
        await db.company_settings.update(existingData.id, {
          ...settings,
          sync_status: 'pending_update',
          updated_at: nowISO(),
        } as any);
        await syncQueue.enqueue('company_settings', 'UPDATE', existingData.id, settings, { id: existingData.id });
      } else {
        const id = crypto.randomUUID();
        await db.company_settings.add({
          id,
          ...createBaseEntity(),
          ...settings,
        } as any);
        await syncQueue.enqueue('company_settings', 'INSERT', id, settings);
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      console.error('Error saving settings:', err);
      alert('Error saving settings: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert('File size must be less than 5MB');
      return;
    }

    setUploadingLogo(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = async () => {
        const base64 = reader.result as string;

        const cloudName = 'dzipcflny';
        const uploadPreset = 'company_logo';

        const formData = new FormData();
        formData.append('file', base64);
        formData.append('upload_preset', uploadPreset);

        const response = await fetch(
          `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
          {
            method: 'POST',
            body: formData,
          }
        );

        const data = await response.json();

        if (data.secure_url) {
          setSettings({ ...settings, logo_url: data.secure_url });
        } else {
          throw new Error(data.error?.message || 'Upload failed');
        }
        setUploadingLogo(false);
      };
    } catch (err: any) {
      console.error('Logo upload error:', err);
      alert('Error uploading logo: ' + err.message);
      setUploadingLogo(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionStatus(null);
    try {
      const result = await testDatabaseConnection(dbConfig);
      if (result.success) {
        setConnectionStatus({ success: true, message: 'Connection successful!' });
      } else {
        setConnectionStatus({ success: false, message: result.error || 'Connection failed' });
      }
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
      setConnectionStatus({ success: true, message: 'Configuration saved! Please refresh the page to apply changes.' });
    } catch (err: any) {
      setConnectionStatus({ success: false, message: err.message || 'Failed to save configuration' });
    } finally {
      setSavingDbConfig(false);
    }
  };

  const handleResetDbConfig = () => {
    clearStoredConfig();
    const originalConfig = {
      url: import.meta.env.VITE_SUPABASE_URL || '',
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    };
    setDbConfig(originalConfig);
    setConnectionStatus({ success: true, message: 'Reset to default configuration. Please refresh to apply.' });
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="p-6">
        <div className="max-w-2xl mx-auto text-center py-12">
          <Settings className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-900">Access Denied</h2>
          <p className="text-gray-500 mt-2">Only administrators can access settings.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Settings className="w-8 h-8 text-primary-600" />
            Settings
          </h1>
          <p className="text-gray-500 mt-1">Configure company information and print settings</p>
        </div>
      </div>

      {/* Database Connection Settings - Super Admin Only */}
      {isSuperAdmin && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-red-50">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-red-600" />
              Database Connection
            </h2>
            <p className="text-sm text-gray-500">Configure Supabase database connection (Super Admin only)</p>
          </div>

          <div className="p-6 space-y-4">
            {connectionStatus && (
              <div className={`p-4 rounded-xl flex items-center gap-3 ${
                connectionStatus.success
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}>
                {connectionStatus.success ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                {connectionStatus.message}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  <Wifi className="w-4 h-4 inline mr-1" />
                  Supabase URL
                </label>
                <input type="url" value={dbConfig.url}
                  onChange={e => setDbConfig({ ...dbConfig, url: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500"
                  placeholder="https://xxxxx.supabase.co" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Anon Key</label>
                <div className="relative">
                  <input type={showAnonKey ? 'text' : 'password'} value={dbConfig.anonKey}
                    onChange={e => setDbConfig({ ...dbConfig, anonKey: e.target.value })}
                    className="w-full px-4 py-2.5 pr-10 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500" />
                  <button type="button" onClick={() => setShowAnonKey(!showAnonKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showAnonKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button onClick={handleTestConnection} disabled={testingConnection || !dbConfig.url || !dbConfig.anonKey}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 disabled:opacity-50">
                {testingConnection ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Test Connection
              </button>
              <button onClick={handleSaveDbConfig} disabled={savingDbConfig}
                className="flex items-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-xl hover:bg-red-700 disabled:opacity-50">
                {savingDbConfig ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Configuration
              </button>
              <button onClick={handleResetDbConfig}
                className="flex items-center gap-2 px-4 py-2.5 border border-slate-200 text-slate-700 rounded-xl hover:bg-slate-50">
                <RefreshCw className="w-4 h-4" />Reset to Default
              </button>
            </div>

            <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5" />
                <div className="text-sm text-amber-800">
                  <p className="font-semibold">Important:</p>
                  <p>Only the public anon key is stored here. Service role keys must stay on the server only. After saving, refresh the page for changes to take effect.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Company Information */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            Company Information
          </h2>
          <p className="text-sm text-gray-500">This information appears on invoices and receipts</p>
        </div>

        <div className="p-6 space-y-4">
          {/* Logo Upload */}
          <div className="flex items-start gap-6">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Company Logo
              </label>
              <div className="w-32 h-32 border-2 border-dashed border-slate-300 rounded-xl flex items-center justify-center bg-slate-50 overflow-hidden">
                {settings.logo_url ? (
                  <img
                    src={settings.logo_url}
                    alt="Company Logo"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center p-4">
                    <Image className="w-8 h-8 text-gray-400 mx-auto mb-1" />
                    <span className="text-xs text-gray-400">No logo</span>
                  </div>
                )}
              </div>
            </div>
            <div className="flex-1">
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Upload Logo
              </label>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 px-4 py-2.5 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50 transition-colors">
                  {uploadingLogo ? (
                    <Loader2 className="w-5 h-5 animate-spin text-primary-600" />
                  ) : (
                    <Upload className="w-5 h-5 text-gray-500" />
                  )}
                  <span className="text-sm font-medium">
                    {uploadingLogo ? 'Uploading...' : 'Choose File'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    disabled={uploadingLogo}
                    className="hidden"
                  />
                </label>
                {uploadingLogo && (
                  <span className="text-sm text-gray-500">Uploading to Cloudinary...</span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1">Recommended: 200x200px, max 5MB (PNG, JPG)</p>

              <label className="block text-sm font-semibold text-gray-700 mt-4 mb-1">
                Or use Logo URL
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={settings.logo_url || ''}
                  onChange={e => setSettings({ ...settings, logo_url: e.target.value })}
                  className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="https://example.com/logo.png"
                />
              </div>
              {settings.logo_url && (
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, logo_url: '' })}
                  className="mt-2 text-sm text-red-600 hover:text-red-700"
                >
                  Remove logo
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Company Name
              </label>
              <input
                type="text"
                value={settings.company_name}
                onChange={e => setSettings({ ...settings, company_name: e.target.value })}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Enter company name"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Tax Number / VIN
              </label>
              <input
                type="text"
                value={settings.company_tax_number}
                onChange={e => setSettings({ ...settings, company_tax_number: e.target.value })}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Tax number or VIN"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                <Phone className="w-4 h-4 inline mr-1" />
                Phone Number
              </label>
              <input
                type="text"
                value={settings.company_phone}
                onChange={e => setSettings({ ...settings, company_phone: e.target.value })}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Phone number"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                <Mail className="w-4 h-4 inline mr-1" />
                Email Address
              </label>
              <input
                type="email"
                value={settings.company_email}
                onChange={e => setSettings({ ...settings, company_email: e.target.value })}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="email@company.com"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              <Building2 className="w-4 h-4 inline mr-1" />
              Address
            </label>
            <textarea
              value={settings.company_address}
              onChange={e => setSettings({ ...settings, company_address: e.target.value })}
              className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Company address"
              rows={2}
            />
          </div>
        </div>
      </div>

      {/* Print Settings */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <Printer className="w-5 h-5" />
            Print Settings
          </h2>
          <p className="text-sm text-gray-500">Configure default print format for receipts</p>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Default Print Format
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className={`flex items-center gap-3 p-4 border-2 rounded-xl cursor-pointer transition-all ${
                settings.default_print_format === 'normal'
                  ? 'border-primary-500 bg-primary-50'
                  : 'border-slate-200 hover:border-slate-300'
              }`}>
                <input
                  type="radio"
                  name="print_format"
                  value="normal"
                  checked={settings.default_print_format === 'normal'}
                  onChange={() => setSettings({ ...settings, default_print_format: 'normal' })}
                  className="w-4 h-4 text-primary-600"
                />
                <div>
                  <p className="font-semibold text-gray-900">Normal (A4/Letter)</p>
                  <p className="text-sm text-gray-500">Standard full-page invoice</p>
                </div>
              </label>

              <label className={`flex items-center gap-3 p-4 border-2 rounded-xl cursor-pointer transition-all ${
                settings.default_print_format === 'thermal'
                  ? 'border-primary-500 bg-primary-50'
                  : 'border-slate-200 hover:border-slate-300'
              }`}>
                <input
                  type="radio"
                  name="print_format"
                  value="thermal"
                  checked={settings.default_print_format === 'thermal'}
                  onChange={() => setSettings({ ...settings, default_print_format: 'thermal' })}
                  className="w-4 h-4 text-primary-600"
                />
                <div>
                  <p className="font-semibold text-gray-900">Thermal (80mm)</p>
                  <p className="text-sm text-gray-500">Small receipt printer format</p>
                </div>
              </label>
            </div>
          </div>

          {settings.default_print_format === 'thermal' && (
            <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
              <p className="text-sm text-amber-800 font-semibold mb-2">Thermal Print Preview:</p>
              <div className="bg-white border-2 border-gray-800 p-3 mx-auto max-w-[280px] text-xs font-mono">
                <p className="text-center font-bold border-b border-gray-400 pb-2 mb-2">
                  {settings.company_name || 'Company Name'}
                </p>
                <p className="text-center text-gray-600">
                  {settings.company_address || 'Address'}
                </p>
                <p className="text-center text-gray-600">
                  {settings.company_phone || 'Phone'}
                </p>
                <div className="border-t border-b border-dashed border-gray-400 my-2 py-1">
                  <p className="text-center">INVOICE #12345</p>
                  <p className="text-center">2024-01-15 12:30</p>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>Item 1</span>
                    <span>100.00</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Item 2</span>
                    <span>50.00</span>
                  </div>
                </div>
                <div className="border-t border-gray-400 mt-2 pt-2">
                  <div className="flex justify-between font-bold">
                    <span>TOTAL</span>
                    <span>150.00</span>
                  </div>
                </div>
                <p className="text-center mt-2 text-gray-600">
                  {settings.receipt_footer || 'Thank you!'}
                </p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              <FileText className="w-4 h-4 inline mr-1" />
              Receipt Footer Message
            </label>
            <textarea
              value={settings.receipt_footer}
              onChange={e => setSettings({ ...settings, receipt_footer: e.target.value })}
              className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Thank you for your business!"
              rows={2}
            />
            <p className="text-xs text-gray-500 mt-1">This message appears at the bottom of receipts</p>
          </div>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex items-center justify-end gap-4">
        {saved && (
          <span className="flex items-center gap-2 text-emerald-600 font-medium">
            <CheckCircle className="w-5 h-5" />
            Settings saved successfully!
          </span>
        )}
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-3 bg-primary-600 text-white rounded-xl font-semibold hover:bg-primary-700 disabled:opacity-50"
        >
          {saving ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="w-5 h-5" />
              Save Settings
            </>
          )}
        </button>
      </div>
    </div>
  );
}
