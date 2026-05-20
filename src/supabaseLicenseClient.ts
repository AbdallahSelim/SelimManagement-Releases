import { createClient, SupabaseClient } from '@supabase/supabase-js';

const licenseSupabaseUrl = import.meta.env.VITE_LICENSE_SUPABASE_URL;
const licenseSupabaseAnonKey = import.meta.env.VITE_LICENSE_SUPABASE_ANON_KEY;

export const licenseSupabase: SupabaseClient = createClient(
  licenseSupabaseUrl,
  licenseSupabaseAnonKey
);
