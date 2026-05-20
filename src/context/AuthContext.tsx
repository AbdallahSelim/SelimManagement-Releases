import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase } from '../supabaseClient';
import { db } from '../db/database';
import { startIdleTimer, stopIdleTimer } from '../services/idleTimer';

export interface UserProfile {
  id: string;
  user_id: string;
  store_id: string | null;
  role: string;
  name: string;
  full_name?: string;
  is_super_admin?: boolean;
  is_hidden?: boolean;
}

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshUserProfile: () => Promise<void>;
  updateCachedUserProfile: (updates: Partial<UserProfile>) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const CACHED_PROFILE_KEY = 'erp_cached_user_profile';
const LOCAL_SESSION_KEY = 'erp_local_session';

function getCachedProfile(): UserProfile | null {
  try {
    const cached = localStorage.getItem(CACHED_PROFILE_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch { return null; }
}

function cacheProfile(profile: UserProfile | null) {
  try {
    if (profile) {
      localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(CACHED_PROFILE_KEY);
    }
  } catch { /* noop */ }
}

// Simple SHA-256 hash using Web Crypto API
async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function isNetworkError(error: any): boolean {
  const msg = (error?.message || error?.error_description || '').toLowerCase();
  return msg.includes('network') || msg.includes('fetch') || msg.includes('failed to fetch') ||
         msg.includes('connection') || msg.includes('timeout') || msg.includes('email not found') === false;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserProfile = async (userId: string, email?: string) => {
    try {
      let data = await db.user_roles
        .filter((r: any) => r.user_id === userId && !r.deleted_at)
        .first();

      if (!data && email) {
        const legacyRole = await db.user_roles
          .filter((r: any) => (r.email || '').toLowerCase() === email.toLowerCase() && !r.deleted_at)
          .first();

        if (legacyRole) {
          const now = new Date().toISOString();
          data = { ...legacyRole, user_id: userId, updated_at: now, sync_status: 'synced', last_synced_at: now };

          const { error } = await supabase.from('user_roles').upsert({
            id: legacyRole.id,
            user_id: userId,
            store_id: legacyRole.store_id,
            role: legacyRole.role,
            name: legacyRole.name,
            is_active: legacyRole.is_active !== false,
            is_hidden: legacyRole.is_hidden || false,
            updated_at: now,
          } as any);

          if (!error) {
            await db.user_roles.put(data as any);
            await db.syncQueue.where({ entity_id: legacyRole.id, table: 'user_roles' }).delete();
          }
        }
      }

      if (data) {
        const isSuperAdmin = data.role === 'super_admin';
        const profile: UserProfile = {
          id: data.id,
          user_id: data.user_id,
          store_id: data.store_id,
          role: data.role,
          name: data.name,
          is_super_admin: isSuperAdmin,
          is_hidden: data.is_hidden || false
        };
        setUserProfile(profile);
        cacheProfile(profile);
      } else {
        const { data: remoteRole } = await supabase
          .from('user_roles')
          .select('*')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .maybeSingle();

        if (remoteRole) {
          const isSuperAdmin = remoteRole.role === 'super_admin' || remoteRole.is_super_admin === true;
          const profile: UserProfile = {
            id: remoteRole.id,
            user_id: remoteRole.user_id,
            store_id: remoteRole.store_id,
            role: remoteRole.role,
            name: remoteRole.name || remoteRole.full_name || 'User',
            full_name: remoteRole.full_name || remoteRole.name || 'User',
            is_super_admin: isSuperAdmin,
            is_hidden: remoteRole.is_hidden || false
          };

          await db.user_roles.put({
            id: remoteRole.id,
            user_id: remoteRole.user_id,
            store_id: remoteRole.store_id,
            role: remoteRole.role,
            name: remoteRole.name || remoteRole.full_name || 'User',
            full_name: remoteRole.full_name || remoteRole.name || 'User',
            phone: remoteRole.phone || '',
            is_active: remoteRole.is_active !== false,
            is_super_admin: isSuperAdmin,
            is_hidden: remoteRole.is_hidden || false,
            created_at: remoteRole.created_at || new Date().toISOString(),
            updated_at: remoteRole.updated_at || new Date().toISOString(),
            deleted_at: remoteRole.deleted_at || null,
            sync_status: 'synced',
            device_id: '',
            branch_id: null,
            version: remoteRole.version || 1,
            last_synced_at: new Date().toISOString(),
          } as any);

          setUserProfile(profile);
          cacheProfile(profile);
          return;
        }

        const cached = getCachedProfile();
        if (cached) {
          setUserProfile(cached);
        } else {
          setUserProfile(null);
        }
      }
    } catch (err) {
      console.error('Error fetching profile, using cached:', err);
      const cached = getCachedProfile();
      if (cached && cached.user_id === userId) {
        setUserProfile(cached);
      } else {
        setUserProfile(null);
      }
    }
  };

  const restoreLocalSession = async () => {
    try {
      const localSession = localStorage.getItem(LOCAL_SESSION_KEY);
      if (!localSession) { setLoading(false); return; }
      const { userId, userName } = JSON.parse(localSession);
      const profile = await db.user_roles
        .filter((r: any) => r.user_id === userId && !r.deleted_at)
        .first();
      if (profile) {
        const isSuperAdmin = profile.role === 'super_admin';
        const p: UserProfile = {
          id: profile.id, user_id: profile.user_id, store_id: profile.store_id,
          role: profile.role, name: profile.name, is_super_admin: isSuperAdmin,
          is_hidden: profile.is_hidden || false, full_name: profile.full_name || profile.name,
        };
        setUserProfile(p);
        cacheProfile(p);
        setUser({ id: profile.user_id, email: userName, app_metadata: {}, user_metadata: { full_name: profile.name }, aud: 'authenticated', created_at: '' } as User);
        setSession({ access_token: 'local', refresh_token: 'local', expires_in: 999999, token_type: 'bearer', user: { id: profile.user_id, email: userName, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' } } as Session);
      }
    } catch { /* noop */ }
    setLoading(false);
  };

  const updatePushTokenWithUser = useCallback(async (userId: string) => {
    const savedToken = localStorage.getItem('push_token');
    if (!savedToken) return;
    try {
      const { supabase } = await import('../supabaseClient');
      await supabase.from('push_tokens').upsert({
        token: savedToken,
        platform: 'android',
        user_id: userId,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'token' });
      localStorage.removeItem('push_token');
    } catch { /* non-critical */ }
  }, []);

  useEffect(() => {
    // Check active sessions and sets the user
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchUserProfile(session.user.id, session.user.email || undefined);
        updatePushTokenWithUser(session.user.id);
      } else setLoading(false);
    }).catch(() => {
      // Offline — try local session
      restoreLocalSession();
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchUserProfile(session.user.id, session.user.email || undefined);
        updatePushTokenWithUser(session.user.id);
      } else {
        setUserProfile(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [updatePushTokenWithUser]);

  useEffect(() => {
    if (user && userProfile !== undefined) {
      setLoading(false);
    } else if (!user) {
      setLoading(false);
    }
  }, [user, userProfile]);

  const signIn = async (email: string, password: string) => {
    // Try Supabase auth first
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (!error) {
      // Online success — store password hash locally for future offline use
      try {
        const hash = await hashPassword(password);
        const role = await db.user_roles
          .filter((r: any) => r.user_id && !r.deleted_at)
          .toArray();
        // Find matching role by name (email-based) or user_id
        const signedInUserId = data.user?.id;
        const matched = role.find((r: any) => r.name?.toLowerCase() === email.toLowerCase() || r.user_id === signedInUserId);
        if (matched) {
          await db.user_roles.update(matched.id, { local_password_hash: hash } as any);
        }
      } catch { /* non-critical */ }
      return { error: null };
    }

    // If network error, try local auth
    const isOffline = isNetworkError(error);
    if (isOffline) {
      try {
        const hash = await hashPassword(password);
        const roles = await db.user_roles
          .filter((r: any) => !r.deleted_at)
          .toArray();
        const matched = roles.find((r: any) => r.local_password_hash === hash);
        
        if (matched) {
          // Set local session
          const profile: UserProfile = {
            id: matched.id, user_id: matched.user_id, store_id: matched.store_id,
            role: matched.role, name: matched.name, is_super_admin: matched.is_super_admin || matched.role === 'super_admin',
            is_hidden: matched.is_hidden || false, full_name: matched.full_name || matched.name,
          };
          setUserProfile(profile);
          cacheProfile(profile);
          localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify({ userId: matched.user_id, userName: email }));
          setUser({ id: matched.user_id, email, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' } as User);
          setSession({ access_token: 'local', refresh_token: 'local', expires_in: 999999, token_type: 'bearer', user: { id: matched.user_id, email, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' } } as Session);
          return { error: null };
        }
        return { error: new Error('Invalid email or password') };
      } catch {
        return { error: new Error('Offline login failed') };
      }
    }

    return { error };
  };

  const signUp = async (email: string, password: string) => {
    const { error } = await supabase.auth.signUp({ email, password });
    return { error };
  };

  const signOut = async () => {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    cacheProfile(null);
    setUser(null);
    setUserProfile(null);
    setSession(null);
    await supabase.auth.signOut();
  };

  useEffect(() => {
    if (user) {
      db.global_settings.get('inactivity_timeout').then(setting => {
        const minutes = (setting?.value as number) || 0;
        if (minutes > 0) {
          startIdleTimer(minutes, () => {
            signOut();
          });
        }
      });
    } else {
      stopIdleTimer();
    }
    return () => stopIdleTimer();
  }, [user]);

  const refreshUserProfile = async () => {
    if (user?.id) {
      await fetchUserProfile(user.id, user.email || undefined);
    }
  };

  const updateCachedUserProfile = (updates: Partial<UserProfile>) => {
    setUserProfile(prev => {
      const next = prev ? { ...prev, ...updates } : null;
      cacheProfile(next);
      return next;
    });
  };

  return (
    <AuthContext.Provider value={{ user, userProfile, session, loading, signIn, signUp, signOut, refreshUserProfile, updateCachedUserProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
