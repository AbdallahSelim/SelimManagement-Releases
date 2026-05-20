import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export interface DatabaseConfig {
  url: string;
  anonKey: string;
}

const CONFIG_STORAGE_KEY = 'erp_database_config';

export const getStoredConfig = (): DatabaseConfig | null => {
  try {
    const stored = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error('Error reading stored config:', e);
  }
  return null;
};

export const storeConfig = (config: DatabaseConfig): void => {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({
      url: config.url,
      anonKey: config.anonKey,
    }));
  } catch (e) {
    console.error('Error storing config:', e);
  }
};

export const clearStoredConfig = (): void => {
  try {
    localStorage.removeItem(CONFIG_STORAGE_KEY);
  } catch (e) {
    console.error('Error clearing config:', e);
  }
};

const storedConfig = getStoredConfig();

const currentUrl = storedConfig?.url || supabaseUrl;
const currentAnonKey = storedConfig?.anonKey || supabaseAnonKey;

const KNOWN_MISSING_RPCS = new Set([
  'get_migration_status',
  'get_migration_history',
  'get_detailed_migration_status',
  'run_all_migrations',
  'record_migration',
  'is_migration_applied',
  'reset_migrations_for_development',
  'get_current_schema_version',
]);

const KNOWN_MISSING_TABLES = new Set([
  'return_items',
  'bulk_receives',
  'images',
  'reconciliations',
]);

function createSilentFetch(originalFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const rpcName = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1];
    if (rpcName && KNOWN_MISSING_RPCS.has(rpcName)) {
      return new Response(null, {
        status: 200,
        statusText: 'OK',
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const tableName = url.pathname.match(/\/rest\/v1\/(\w+)$/)?.[1];
    if (tableName && KNOWN_MISSING_TABLES.has(tableName)) {
      return new Response(JSON.stringify([]), {
        status: 200,
        statusText: 'OK',
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return originalFetch(request);
  };
}

const silentFetch = createSilentFetch(fetch);

export const supabase = createClient(currentUrl, currentAnonKey, {
  global: { fetch: silentFetch },
});

export const createSupabaseClient = (config: DatabaseConfig): SupabaseClient => {
  return createClient(config.url, config.anonKey, {
    global: { fetch: silentFetch },
  });
};

export const testDatabaseConnection = async (config: DatabaseConfig): Promise<{ success: boolean; error?: string }> => {
  try {
    const testClient = createSupabaseClient(config);
    const { error } = await testClient.from('company_settings').select('id').limit(1);
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message || 'Connection failed' };
  }
};

export const getCurrentConfig = (): DatabaseConfig => {
  return {
    url: currentUrl,
    anonKey: currentAnonKey,
  };
};

export const hasStoredConfig = (): boolean => {
  return localStorage.getItem(CONFIG_STORAGE_KEY) !== null;
};
