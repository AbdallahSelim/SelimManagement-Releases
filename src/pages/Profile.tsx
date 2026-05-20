import { useEffect, useState } from 'react';
import { User, Mail, Shield, Store, Save, Loader2, CheckCircle, AlertCircle, KeyRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { db } from '../db/database';
import { supabase } from '../supabaseClient';
import { createBaseEntity, markUpdated } from '../db/sync/metadata';

export default function Profile() {
  const { user, userProfile, updateCachedUserProfile, refreshUserProfile } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [storeName, setStoreName] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setFullName(userProfile?.full_name || userProfile?.name || '');
    setDisplayName(userProfile?.name || userProfile?.full_name || '');

    const loadLocalDetails = async () => {
      if (!userProfile) return;

      const roleRow = await db.user_roles.get(userProfile.id);
      if (roleRow?.phone) setPhone(roleRow.phone);

      if (userProfile.store_id) {
        const store = await db.stores.get(userProfile.store_id);
        setStoreName(store?.name_en || userProfile.store_id);
      } else {
        setStoreName('All stores');
      }
    };

    loadLocalDetails();
  }, [userProfile]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!userProfile) return;

    const cleanName = displayName.trim();
    const cleanFullName = fullName.trim() || cleanName;

    if (!cleanName) {
      setMessage({ type: 'error', text: 'Display name is required.' });
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      const existing = await db.user_roles.get(userProfile.id);
      const base = existing ? markUpdated(existing) : createBaseEntity();
      const row = {
        ...base,
        ...(existing || {}),
        id: userProfile.id,
        user_id: userProfile.user_id || user?.id || userProfile.id,
        store_id: userProfile.store_id || null,
        role: userProfile.role,
        name: cleanName,
        full_name: cleanFullName,
        phone: phone.trim(),
        is_active: true,
        is_super_admin: userProfile.is_super_admin === true,
        is_hidden: userProfile.is_hidden === true,
        sync_status: existing ? 'pending_update' as const : 'pending_create' as const,
        updated_at: new Date().toISOString(),
      };

      await db.user_roles.put(row as any);

      await supabase.auth.updateUser({
        data: { full_name: cleanFullName, name: cleanName },
      });

      await supabase
        .from('user_roles')
        .upsert({
          id: userProfile.id,
          user_id: row.user_id,
          store_id: row.store_id,
          role: row.role,
          name: row.name,
          is_active: true,
          is_hidden: row.is_hidden,
          updated_at: row.updated_at,
        } as any);

      if (user?.id) {
        await supabase
          .from('user_profiles')
          .upsert({
            id: user.id,
            email: user.email,
            full_name: cleanFullName,
            phone: phone.trim(),
            updated_at: row.updated_at,
          } as any);
      }

      updateCachedUserProfile({ name: cleanName, full_name: cleanFullName });
      await refreshUserProfile();
      setMessage({ type: 'success', text: 'Profile updated successfully.' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error?.message || 'Failed to update profile.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
          <p className="text-sm text-slate-500">Manage your account details and sign-in identity.</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xl">
              {user?.email?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">{user?.email || 'Local user'}</p>
              <p className="text-sm text-slate-500 capitalize">
                {userProfile?.is_super_admin ? 'Super Admin' : userProfile?.role || 'User'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="p-6 space-y-5">
            {message && (
              <div className={`p-4 rounded-xl border flex items-center gap-3 ${
                message.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}>
                {message.type === 'success' ? <CheckCircle className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                <p className="text-sm">{message.text}</p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <label className="block">
                <span className="text-sm font-semibold text-slate-700 mb-1 flex items-center gap-2">
                  <User className="w-4 h-4 text-slate-400" />
                  Display Name
                </span>
                <input
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  required
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700 mb-1 flex items-center gap-2">
                  <User className="w-4 h-4 text-slate-400" />
                  Full Name
                </span>
                <input
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700 mb-1 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-slate-400" />
                  Email
                </span>
                <input
                  value={user?.email || ''}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-slate-50 text-slate-500"
                  disabled
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700 mb-1">Phone</span>
                <input
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700 mb-1 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-slate-400" />
                  Role
                </span>
                <input
                  value={userProfile?.is_super_admin ? 'Super Admin' : userProfile?.role || 'User'}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-slate-50 text-slate-500 capitalize"
                  disabled
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700 mb-1 flex items-center gap-2">
                  <Store className="w-4 h-4 text-slate-400" />
                  Store Access
                </span>
                <input
                  value={storeName}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-slate-50 text-slate-500"
                  disabled
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex items-center justify-center gap-2 px-5 py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                Save Profile
              </button>
              <button
                type="button"
                onClick={() => navigate('/change-password')}
                className="flex items-center justify-center gap-2 px-5 py-3 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
              >
                <KeyRound className="w-5 h-5" />
                Change Password
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
