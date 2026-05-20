import React, { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import { getCurrentConfig, supabase } from '../supabaseClient';
import { UserCog, Search, Shield, LayoutDashboard, KeyRound, X, Plus, Trash2, Lock } from 'lucide-react';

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

async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function createAuthUser(email: string, password: string, name: string): Promise<string> {
  const config = getCurrentConfig();
  const response = await fetch(`${config.url}/auth/v1/signup`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
      data: { full_name: name, name },
    }),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = result?.msg || result?.message || '';
    if (response.status === 400 && message.toLowerCase().includes('registered')) {
      const loginResponse = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${config.anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      const loginResult = await loginResponse.json().catch(() => ({}));
      if (loginResponse.ok && loginResult?.user?.id) {
        return loginResult.user.id;
      }
    }
    throw new Error(message || 'Failed to create login account');
  }

  const userId = result?.user?.id || result?.id;
  if (!userId) {
    throw new Error('Auth account was created but no user ID was returned');
  }

  return userId;
}

interface Store {
  id: string;
  name_en: string;
  name_ar: string;
}

interface UserRole {
  id: string;
  user_id: string;
  store_id: string | null;
  role: string;
  name: string;
  phone?: string | null;
  is_active: boolean;
  created_at: string;
  store?: Store;
}

export default function Users() {
  const { userProfile } = useAuth();
  const [users, setUsers] = useState<UserRole[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRole | null>(null);
  const [uploading, setUploading] = useState(false);
  
  const [isEditing, setIsEditing] = useState(false);
  
  // Form State
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    role: 'cashier',
    store_id: '',
    is_active: true
  });

  // Password change state
  const [passwordData, setPasswordData] = useState({
    newPassword: '',
    confirmPassword: ''
  });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  // Check if current user is admin
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'super_admin';
  const isSuperAdmin = userProfile?.is_super_admin === true;

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // Get current user's store for filtering
      const currentUserStoreId = userProfile?.store_id;

      let data = await db.user_roles
        .filter((u: any) => !u.is_hidden && !u.deleted_at)
        .reverse()
        .sortBy('created_at');
      data = data.reverse();
        
      // Filter by store for non-admin users
      if (!isAdmin && currentUserStoreId) {
        data = data.filter((u: any) => u.store_id === currentUserStoreId || !u.store_id);
      }

      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        data = data.filter((u: any) => (u.name || '').toLowerCase().includes(q));
      }

      // Manually join stores
      const storesData = await db.stores.toArray();
      const storeMap = new Map(storesData.map((s: any) => [s.id, { id: s.id, name_en: s.name_en, name_ar: s.name_ar }]));
      data = data.map((u: any) => ({ ...u, store: u.store_id ? storeMap.get(u.store_id) || null : null }));

      setUsers(data || []);
    } catch (err: any) {
      console.error('Error fetching users:', err);
      setError(err.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  const fetchStores = async () => {
    try {
      const data = await db.stores
        .filter((s: any) => s.is_active && !s.deleted_at)
        .sortBy('name_en');
      setStores(data || []);
    } catch (error) {
      console.error('Error fetching stores:', error);
    }
  };

  useEffect(() => {
    fetchStores();
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [searchQuery, userProfile?.store_id, userProfile?.role]);

  const handleEdit = async (user: UserRole) => {
    setEditingUser(user);
    setIsEditing(true);

    // Use local user data (offline-first)
    let userEmail = (user as any).email || '';
    let userPhone = user.phone || '';

    setFormData({
      name: user.name || '',
      email: userEmail,
      phone: userPhone,
      password: '',
      confirmPassword: '',
      role: user.role,
      store_id: user.store_id || '',
      is_active: user.is_active
    });
    setShowModal(true);
  };

  const handleChangePassword = (user: UserRole) => {
    setEditingUser(user);
    setPasswordData({
      newPassword: '',
      confirmPassword: ''
    });
    setPasswordError(null);
    setPasswordSuccess(false);
    setShowPasswordModal(true);
  };
  
  const handleAddNewUser = () => {
    setIsEditing(false);
    setEditingUser(null);
    setFormData({
      name: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
      role: 'cashier',
      store_id: userProfile?.store_id || '',
      is_active: true
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setUploading(true);

      // Validate passwords match
      if (!isEditing && formData.password !== formData.confirmPassword) {
        throw new Error('Passwords do not match');
      }

if (isEditing && editingUser) {
      // Update user locally (offline-first)
      await dbUpdate('user_roles', editingUser.id, {
        name: formData.name,
        role: formData.role,
        store_id: formData.store_id || null,
        is_active: formData.is_active,
      });
      } else {
        // Create the auth login first, then attach the ERP role to that real auth.users id.
        if (!formData.name) {
          throw new Error('Name is required for new users.');
        }
        if (!formData.email) {
          throw new Error('Email is required for new users.');
        }
        if (formData.password.length < 6) {
          throw new Error('Password must be at least 6 characters');
        }

      const roleId = crypto.randomUUID();
      const userId = await createAuthUser(formData.email.trim().toLowerCase(), formData.password, formData.name.trim());
      const passwordHash = await hashPassword(formData.password);
      const now = new Date().toISOString();
      const roleRow = {
        ...createBaseEntity(),
        id: roleId,
        user_id: userId,
        name: formData.name.trim(),
        full_name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: formData.phone || null,
        role: formData.role,
        store_id: formData.store_id || null,
        is_active: formData.is_active,
        is_super_admin: formData.role === 'super_admin',
        is_hidden: false,
        local_password_hash: passwordHash,
        created_at: now,
        updated_at: now,
        sync_status: 'synced' as const,
        last_synced_at: now,
      };

      const { error: roleError } = await supabase.from('user_roles').insert({
        id: roleRow.id,
        user_id: roleRow.user_id,
        store_id: roleRow.store_id,
        role: roleRow.role,
        name: roleRow.name,
        is_active: roleRow.is_active,
        is_hidden: roleRow.is_hidden,
        created_at: roleRow.created_at,
        updated_at: roleRow.updated_at,
      } as any);

      if (roleError) throw roleError;

      await supabase.from('user_profiles').upsert({
        id: userId,
        email: roleRow.email,
        full_name: roleRow.full_name,
        phone: roleRow.phone,
        is_active: roleRow.is_active,
        store_id: roleRow.store_id,
        updated_at: roleRow.updated_at,
      } as any);

      await db.user_roles.put(roleRow as any);
      }
      
      setShowModal(false);
      fetchUsers();
    } catch (err: any) {
      console.error('Error saving user:', err);
      alert(err.message || 'Failed to save user');
    } finally {
      setUploading(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(false);

    try {
      if (passwordData.newPassword.length < 6) {
        throw new Error('Password must be at least 6 characters');
      }

      if (passwordData.newPassword !== passwordData.confirmPassword) {
        throw new Error('Passwords do not match');
      }

      setPasswordLoading(true);

      // Get the auth user ID from the user_roles table
      if (!editingUser) {
        throw new Error('User not found');
      }

      // Update password locally (offline-first)
      await dbUpdate('user_roles', editingUser.id, {
        local_password_hash: passwordData.newPassword,
      });

      setPasswordSuccess(true);
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordSuccess(false);
      }, 2000);
    } catch (err: any) {
      console.error('Error changing password:', err);
      setPasswordError(err.message || 'Failed to change password');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleDelete = async (roleId: string) => {
    if (!window.confirm("Are you sure you want to remove this user's system access?")) return;
    try {
      await dbSoftDelete('user_roles', roleId);
      fetchUsers();
    } catch(err: any) {
      alert("Failed to delete user role: " + err.message);
    }
  };

  const mapRoleToBadge = (role: string) => {
    switch (role) {
      case 'admin':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-100 text-rose-700">Admin</span>;
      case 'manager':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-indigo-100 text-indigo-700">Manager</span>;
      case 'cashier':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-700">Cashier</span>;
      case 'collector':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-purple-100 text-purple-700">Collector</span>;
      case 'field_agent':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-100 text-amber-700">Field Agent</span>;
      default:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">{role}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <UserCog className="w-8 h-8 text-primary-600" />
            Users & Permissions
          </h1>
          <p className="text-gray-500 mt-1">Manage system user roles, access, and store assignments.</p>
        </div>
        
        {isAdmin && (
          <button
            onClick={handleAddNewUser}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 shadow-lg shadow-primary-500/30 transition-all font-semibold"
          >
            <Plus className="w-5 h-5" />
            Add New User
          </button>
        )}
      </div>

      {/* Store info for non-admin users */}
      {!isAdmin && (
        <div className="bg-amber-50 border border-amber-100 p-4 rounded-xl flex items-start gap-3">
          <Shield className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-amber-800 leading-relaxed">
            You can only view users from your assigned store. Contact an administrator to manage other store users.
          </p>
        </div>
      )}

      {/* Constraints info panel */}
      {isAdmin && (
        <div className="bg-sky-50 border border-sky-100 p-4 rounded-xl flex items-start gap-3">
          <Shield className="w-5 h-5 text-sky-600 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-sky-800 leading-relaxed">
            Users must first have a valid account on the system (Auth layer) before they can be configured here. 
            The SQL database links permissions directly to existing authenticated users. Here you can edit the roles and restrict users to specific stores.
          </p>
        </div>
      )}

      {/* Filters and Search */}
      <div className="bg-white/60 backdrop-blur-xl p-4 rounded-2xl shadow-sm border border-slate-200/60">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1">
            <div className="relative">
              <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search users by name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 bg-white"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white/80 backdrop-blur-xl rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">User Profile</th>
                <th className="text-left px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Assigned Store</th>
                <th className="text-left px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Role</th>
                <th className="text-center px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="text-right px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto mb-4"></div>
                    Loading users...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-rose-500 font-medium">
                    Error loading users: {error}
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500 bg-slate-50/50">
                    <Shield className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    No users found requiring configuration. 
                  </td>
                </tr>
              ) : (
                users.map((user) => (
<tr key={user.id} className="hover:bg-slate-50/80 transition-colors">
              <td className="px-6 py-4">
                <div>
                  <div className="font-semibold text-slate-900">{user.name || 'Unnamed User'}</div>
                  <div className="text-xs text-slate-400 font-mono truncate max-w-[150px]" title={user.user_id}>UID: {user.user_id.split('-')[0]}***</div>
                  {user.phone && <div className="text-xs text-slate-400">{user.phone}</div>}
                </div>
              </td>
                    <td className="px-6 py-4">
                      {user.store ? (
                        <div className="flex items-center gap-2">
                          <LayoutDashboard className="w-4 h-4 text-slate-400" />
                          <span className="text-sm font-medium text-slate-700">{user.store.name_en}</span>
                        </div>
                      ) : (
                        <span className="text-sm text-slate-400 italic">Global Analytics</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {mapRoleToBadge(user.role)}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-flex w-2.5 h-2.5 rounded-full ${user.is_active ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-rose-500'}`}></span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {isAdmin && (
                          <>
                            <button
                              onClick={() => handleChangePassword(user)}
                              className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                              title="Change Password"
                            >
                              <Lock className="w-5 h-5" />
                            </button>
                            <button
                              onClick={() => handleEdit(user)}
                              className="p-2 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                              title="Edit Permissions"
                            >
                              <KeyRound className="w-5 h-5" />
                            </button>
                            <button
                              onClick={() => handleDelete(user.id)}
                              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete User Access"
                            >
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white/90 backdrop-blur-xl rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-6 h-6 text-primary-600" />
                {isEditing ? 'Edit User Access' : 'Create New User'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-xl transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
<form onSubmit={handleSubmit} className="p-6 space-y-6">

            {!isEditing && (
              <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl mb-4">
                <h4 className="text-sm font-semibold text-amber-800 mb-1">Important Account Note</h4>
                <p className="text-xs text-amber-700">If email confirmation is enabled on your Supabase project, they won't be able to log in until verifying the email. Please disable it in Supabase Auth settings to enable immediate login.</p>
              </div>
            )}

            {/* Email field - shown always */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Email Address</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white/50"
                placeholder="user@erp.com"
                required
              />
            </div>

            {/* Phone field - shown always */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Phone Number</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white/50"
                placeholder="+264811234567"
              />
            </div>

            {/* Password fields (Creation only) */}
            {!isEditing && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Password</label>
                  <input
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white/50"
                    placeholder="Password"
                    required
                    minLength={6}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Confirm Password</label>
                  <input
                    type="password"
                    value={formData.confirmPassword}
                    onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white/50"
                    placeholder="Confirm"
                    required
                    minLength={6}
                  />
                </div>
              </div>
            )}

              {/* Profile Name */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Display Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white/50"
                  placeholder="Employee Name"
                  required
                />
              </div>

              {/* Store Assignment */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Assigned Store/Branch</label>
                <select
                  value={formData.store_id}
                  onChange={(e) => setFormData({ ...formData, store_id: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white/50"
                >
                  <option value="">-- No Store Restrictions (Admins) --</option>
                  {stores.map(store => (
                    <option key={store.id} value={store.id}>{store.name_en} ({store.name_ar})</option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 mt-2">Cashiers and Field Agents MUST be bound to a store branch to process transactions accurately.</p>
              </div>

              {/* Role */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">System Role</label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white/50 font-medium"
                  >
                    <option value="admin">Administrator (Full Access)</option>
                    <option value="manager">Manager (Reports & Auditing)</option>
                    <option value="cashier">Cashier (Store Sales)</option>
                    <option value="collector">Collector (Installment Collection)</option>
                    <option value="field_agent">Field Agent (External / Field Sales)</option>
                  </select>
              </div>

              {/* Status Toggle */}
              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Account Status</h4>
                  <p className="text-xs text-slate-500 mt-0.5">Disabling account strips immediate login/usage access.</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={formData.is_active}
                    onChange={(e) => setFormData(prev => ({ ...prev, is_active: e.target.checked }))}
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-6 py-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 font-semibold text-slate-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-6 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 shadow-lg shadow-primary-500/30 disabled:opacity-50 font-semibold transition-colors"
                >
                  {uploading ? 'Saving...' : (isEditing ? 'Update Permissions' : 'Create User')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Password Change Modal */}
      {showPasswordModal && editingUser && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white/90 backdrop-blur-xl rounded-2xl max-w-md w-full shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-6 h-6 text-amber-600" />
                Change Password
              </h2>
              <button
                onClick={() => setShowPasswordModal(false)}
                className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-xl transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handlePasswordChange} className="p-6 space-y-6">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                <p className="text-sm text-slate-600">
                  Changing password for: <span className="font-semibold">{editingUser.name}</span>
                </p>
              </div>

              {passwordError && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg text-sm">
                  {passwordError}
                </div>
              )}

              {passwordSuccess && (
                <div className="bg-green-50 border border-green-200 text-green-600 px-4 py-3 rounded-lg text-sm">
                  Password changed successfully!
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">New Password</label>
                <input
                  type="password"
                  value={passwordData.newPassword}
                  onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent bg-white/50"
                  placeholder="Enter new password"
                  required
                  minLength={6}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Confirm New Password</label>
                <input
                  type="password"
                  value={passwordData.confirmPassword}
                  onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent bg-white/50"
                  placeholder="Confirm new password"
                  required
                  minLength={6}
                />
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-6 py-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 font-semibold text-slate-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordLoading}
                  className="px-6 py-2.5 bg-amber-600 text-white rounded-xl hover:bg-amber-700 shadow-lg shadow-amber-500/30 disabled:opacity-50 font-semibold transition-colors"
                >
                  {passwordLoading ? 'Changing...' : 'Change Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
