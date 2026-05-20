-- Diagnostic and Fix SQL for Supabase Database Permissions
-- Run this in Supabase SQL Editor

-- 1. First, check where your tables are located
SELECT 
    table_schema, 
    table_name 
FROM information_schema.tables 
WHERE table_schema = 'public'
ORDER BY table_name;

-- 2. Check if there are tables in other schemas
SELECT 
    table_schema, 
    count(*) as table_count
FROM information_schema.tables 
WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
GROUP BY table_schema;

-- 3. Try granting explicit permissions (if tables exist in public schema)
-- Run each statement individually

-- Grant all on public schema tables
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO postgres;

-- 4. If tables don't exist in public, check actual schema
-- This will show you exactly where your tables are
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       c.relkind AS type
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r'
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, c.relname;

-- 5. If tables exist in a different schema (like auth or extensions), 
-- you need to either:
-- a) Recreate tables in public schema, OR
-- b) Move to a new Supabase project

-- 6. Test insert directly (this should work if permissions are correct)
-- SELECT 1 as test;

-- 7. List all functions
-- SELECT routine_name, routine_schema 
-- FROM information_schema.routines 
-- WHERE routine_schema = 'public';
