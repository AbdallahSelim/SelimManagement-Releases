-- =============================================
-- AGGRESSIVE FIX for "permission denied for schema public"
-- This covers ALL possible permission scenarios
-- Run this in Supabase SQL Editor
-- =============================================

-- First, check current permissions (diagnostic)
SELECT 
  'service_role' as role_name,
  has_schema_privilege('service_role', 'public', 'USAGE') as has_usage,
  has_schema_privilege('service_role', 'public', 'CREATE') as has_create;

-- Fix schema ownership and permissions
ALTER SCHEMA public OWNER TO postgres;
GRANT ALL ON SCHEMA public TO postgres;
GRANT ALL ON SCHEMA public TO public;
GRANT ALL ON SCHEMA public TO anon;
GRANT ALL ON SCHEMA public TO authenticated;
GRANT ALL ON SCHEMA public TO service_role;

-- Grant on all existing objects
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;

-- Set default privileges for FUTURE objects created by postgres
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public 
  GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public 
  GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public 
  GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;

-- Also for supabase_admin role (which creates tables in some Supabase versions)
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public 
  GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public 
  GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public 
  GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;

-- Verify permissions after fix
SELECT 
  r.rolname,
  has_schema_privilege(r.rolname, 'public', 'USAGE') as has_usage,
  has_schema_privilege(r.rolname, 'public', 'CREATE') as has_create
FROM pg_roles r
WHERE r.rolname IN ('anon', 'authenticated', 'service_role', 'postgres')
ORDER BY r.rolname;
