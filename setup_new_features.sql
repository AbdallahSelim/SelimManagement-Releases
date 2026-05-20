-- =============================================
-- إضافة جميع الميزات الجديدة (Clone, System Settings, DB Config)
-- شغّل هذا على قاعدة البيانات الجديدة
-- =============================================

-- 1. تحديث CHECK constraint لدعم super_admin
ALTER TABLE user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
ALTER TABLE user_roles ADD CONSTRAINT user_roles_role_check 
CHECK (role IN ('admin', 'manager', 'cashier', 'collector', 'field_agent', 'super_admin'));

-- 2. إضافة is_hidden (إذا لم يكن موجوداً)
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN DEFAULT false;

-- 3. إعداد المستخدم Abdallah Selim كـ super_admin
INSERT INTO user_roles (user_id, name, role, is_active, is_hidden)
VALUES ('5302c9a9-edfd-4661-a190-e5f3009b3d8b', 'Abdallah Selim', 'super_admin', true, true)
ON CONFLICT (user_id) DO UPDATE SET 
    role = 'super_admin', is_hidden = true;

-- 4. إنشاء system_settings
CREATE TABLE IF NOT EXISTS system_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    setting_key VARCHAR(100) NOT NULL UNIQUE,
    setting_value TEXT,
    setting_type VARCHAR(50) DEFAULT 'string',
    description TEXT,
    is_encrypted BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. إنشاء db_connection_config
CREATE TABLE IF NOT EXISTS db_connection_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_name VARCHAR(100) NOT NULL DEFAULT 'default',
    supabase_url TEXT NOT NULL,
    supabase_anon_key TEXT NOT NULL,
    supabase_service_role_key TEXT,
    is_active BOOLEAN DEFAULT false,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(config_name)
);

-- 6. إنشاء database_clone_history
CREATE TABLE IF NOT EXISTS database_clone_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clone_type VARCHAR(50) NOT NULL CHECK (clone_type IN ('full', 'structure_only', 'data_only')),
    source_host VARCHAR(255),
    target_host VARCHAR(255),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    tables_count INTEGER DEFAULT 0,
    total_rows BIGINT DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE,
    created_by UUID
);

-- 7. دوال الـ Clone
CREATE OR REPLACE FUNCTION generate_database_clone_sql()
RETURNS TEXT AS $$
DECLARE
    is_super BOOLEAN;
    sql_output TEXT := '';
    tbl TEXT;
    col_record RECORD;
    idx_record RECORD;
    fk_record RECORD;
    func_record RECORD;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN '-- ERROR: Unauthorized - Super Admin access required';
    END IF;

    sql_output := '-- DATABASE CLONE GENERATED ON ' || NOW()::TEXT || E'\n\n';
    sql_output := sql_output || 'CREATE SCHEMA IF NOT EXISTS public;' || E'\n\n';
    sql_output := sql_output || 'CREATE EXTENSION IF NOT EXISTS "pgcrypto";' || E'\n';
    sql_output := sql_output || 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";' || E'\n\n';

    FOR tbl IN SELECT t.tablename FROM pg_catalog.pg_tables t WHERE t.schemaname = 'public' AND t.tablename NOT IN ('schema_migrations', 'migrations_registry') ORDER BY t.tablename
    LOOP
        sql_output := sql_output || 'CREATE TABLE IF NOT EXISTS ' || tbl.tablename || ' (' || E'\n';
        FOR col_record IN
            SELECT a.attname,
                   pg_catalog.format_type(a.atttypid, a.atttypmod) as data_type,
                   a.attnotnull,
                   COALESCE(d.adsrc, '') as default_val,
                   a.atthasdef as has_default,
                   a.attidentity
            FROM pg_catalog.pg_attribute a
            LEFT JOIN pg_catalog.pg_attrdef d ON (a.attrelid = d.adrelid AND a.attnum = d.adnum)
            WHERE a.attrelid = (tbl.tablename::regclass)::oid
              AND a.attnum > 0
              AND NOT a.attisdropped
            ORDER BY a.attnum
        LOOP
            sql_output := sql_output || '    ' || col_record.attname || ' ' || col_record.data_type;
            IF col_record.attnotnull THEN sql_output := sql_output || ' NOT NULL'; END IF;
            IF col_record.has_default AND col_record.attidentity = '' THEN
                sql_output := sql_output || ' DEFAULT ' || col_record.default_val;
            END IF;
            sql_output := sql_output || ',' || E'\n';
        END LOOP;
        sql_output := LEFT(sql_output, LENGTH(sql_output) - 2) || E'\n);' || E'\n\n';
    END LOOP;

    -- Indexes
    sql_output := sql_output || '-- INDEXES' || E'\n\n';
    FOR idx_record IN
        SELECT i.indexrelid::regclass::text as index_name, t.tablename, pg_get_indexdef(i.indexrelid) as index_def
        FROM pg_catalog.pg_index i
        JOIN pg_catalog.pg_class c ON i.indrelid = c.oid
        JOIN pg_catalog.pg_tables t ON t.tablename = c.relname AND t.schemaname = 'public'
        WHERE i.indisprimary = false AND t.schemaname = 'public'
        ORDER BY t.tablename
    LOOP
        sql_output := sql_output || idx_record.index_def || ';' || E'\n\n';
    END LOOP;

    -- Foreign Keys
    sql_output := sql_output || '-- FOREIGN KEYS' || E'\n\n';
    FOR fk_record IN
        SELECT con.conname as fk_name, conrelid::regclass::text as source_table, pg_get_constraintdef(con.oid) as constraint_def
        FROM pg_catalog.pg_constraint con
        JOIN pg_catalog.pg_class c ON con.conrelid = c.oid
        JOIN pg_catalog.pg_tables t ON t.tablename = c.relname AND t.schemaname = 'public'
        WHERE con.contype = 'f' AND t.schemaname = 'public'
        ORDER BY source_table
    LOOP
        sql_output := sql_output || 'ALTER TABLE ' || fk_record.source_table || E'\n';
        sql_output := sql_output || '    ADD CONSTRAINT ' || fk_record.fk_name || E'\n';
        sql_output := sql_output || '    ' || fk_record.constraint_def || ';' || E'\n\n';
    END LOOP;

    -- Record clone history
    INSERT INTO database_clone_history (clone_type, status, tables_count, started_at, completed_at, created_by)
    VALUES ('structure_only', 'completed', 
        (SELECT COUNT(*) FROM pg_catalog.pg_tables WHERE schemaname = 'public'),
        NOW(), NOW(), auth.uid());

    RETURN sql_output;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Clone Full (مع البيانات)
CREATE OR REPLACE FUNCTION generate_full_database_clone_sql()
RETURNS TEXT AS $$
DECLARE
    is_super BOOLEAN;
    sql_output TEXT := '';
    tbl TEXT;
    row_data RECORD;
    col_list TEXT;
    row_count INTEGER := 0;
    table_count INTEGER := 0;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN '-- ERROR: Unauthorized';
    END IF;

    sql_output := generate_database_clone_sql();
    sql_output := sql_output || E'\n-- DATA INSERTS' || E'\n\n';

    FOR tbl IN SELECT t.tablename FROM pg_catalog.pg_tables t WHERE t.schemaname = 'public' AND t.tablename NOT IN ('schema_migrations', 'migrations_registry', 'database_clone_history') ORDER BY t.tablename
    LOOP
        SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum)
        INTO col_list
        FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = (tbl.tablename::regclass)::oid
          AND a.attnum > 0 AND NOT a.attisdropped;

        IF col_list IS NOT NULL AND col_list <> '' THEN
            EXECUTE format('SELECT COUNT(*) FROM %I', tbl.tablename) INTO row_count;
            IF row_count > 0 THEN
                sql_output := sql_output || '-- ' || tbl.tablename || ' (' || row_count || ' rows)' || E'\n';
                sql_output := sql_output || 'INSERT INTO ' || tbl.tablename || ' (' || col_list || ')' || E'\n';
                sql_output := sql_output || 'SELECT * FROM jsonb_populate_recordset(NULL::' || tbl.tablename || ', ' || E'\n''[' || E'\n';

                FOR row_data IN EXECUTE format('SELECT row_to_json(r)::text as json_row FROM (SELECT * FROM %I) r', tbl.tablename)
                LOOP
                    sql_output := sql_output || '        ' || row_data.json_row || ',' || E'\n';
                END LOOP;
                sql_output := LEFT(sql_output, LENGTH(sql_output) - 2) || E'\n'']''::jsonb' || E'\n);' || E'\n\n';
                table_count := table_count + 1;
            END IF;
        END IF;
    END LOOP;

    INSERT INTO database_clone_history (clone_type, status, tables_count, total_rows, started_at, completed_at, created_by)
    VALUES ('full', 'completed', table_count, 0, NOW(), NOW(), auth.uid());

    RETURN sql_output;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- دالة التحقق من super_admin
CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- دالة حفظ إعدادات DB
CREATE OR REPLACE FUNCTION save_db_connection_config(
    p_config_name TEXT,
    p_supabase_url TEXT,
    p_anon_key TEXT,
    p_service_key TEXT DEFAULT NULL,
    p_set_active BOOLEAN DEFAULT false
) RETURNS JSONB AS $$
DECLARE
    is_super BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
    END IF;

    IF p_set_active THEN
        UPDATE db_connection_config SET is_active = false;
    END IF;

    INSERT INTO db_connection_config (config_name, supabase_url, supabase_anon_key, supabase_service_role_key, is_active, created_by)
    VALUES (p_config_name, p_supabase_url, p_anon_key, p_service_key, p_set_active, auth.uid())
    ON CONFLICT (config_name) DO UPDATE SET
        supabase_url = EXCLUDED.supabase_url,
        supabase_anon_key = EXCLUDED.supabase_anon_key,
        supabase_service_role_key = EXCLUDED.supabase_service_role_key,
        is_active = CASE WHEN p_set_active THEN true ELSE db_connection_config.is_active END,
        updated_at = NOW();

    RETURN jsonb_build_object('success', true, 'message', 'Configuration saved successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RLS للتأكد
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE db_connection_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE database_clone_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super_admin_access_system_settings" ON system_settings;
CREATE POLICY "super_admin_access_system_settings" ON system_settings FOR ALL TO authenticated USING (
    auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'super_admin' AND is_active = true)
);

DROP POLICY IF EXISTS "super_admin_access_db_config" ON db_connection_config;
CREATE POLICY "super_admin_access_db_config" ON db_connection_config FOR ALL TO authenticated USING (
    auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'super_admin' AND is_active = true)
);

DROP POLICY IF EXISTS "super_admin_access_clone_history" ON database_clone_history;
CREATE POLICY "super_admin_access_clone_history" ON database_clone_history FOR ALL TO authenticated USING (
    auth.uid() IN (SELECT user_id FROM user_roles WHERE role = 'super_admin' AND is_active = true)
);

-- التحديثات الدفعة (batch)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
