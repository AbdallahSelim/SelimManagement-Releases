-- =============================================
-- Database Management Functions
-- Run this in Supabase SQL Editor
-- =============================================

-- 1. get_table_statistics function
CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE(table_name TEXT, row_count BIGINT) AS $$
BEGIN
RETURN QUERY
SELECT
t.table_name::TEXT,
c.reltuples::BIGINT as row_count
FROM information_schema.tables t
JOIN pg_class c ON c.relname = t.table_name
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE t.table_schema = 'public'
AND t.table_type = 'BASE TABLE'
ORDER BY t.table_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_table_statistics() TO authenticated;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO anon;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO service_role;

-- 2. export_table_data function
CREATE OR REPLACE FUNCTION export_table_data(p_table_name TEXT)
RETURNS JSONB AS $$
DECLARE
v_result JSONB;
BEGIN
EXECUTE format('SELECT jsonb_agg(row_to_json(t)) FROM %I t', p_table_name)
INTO v_result;
RETURN jsonb_build_object(
'success', true,
'table_name', p_table_name,
'data', COALESCE(v_result, '[]'::jsonb),
'exported_at', NOW()::text
);
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object(
'success', false,
'error', SQLERRM,
'table_name', p_table_name
);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION export_table_data TO authenticated;
GRANT EXECUTE ON FUNCTION export_table_data TO anon;
GRANT EXECUTE ON FUNCTION export_table_data TO service_role;

-- 3. create_database_backup function
CREATE OR REPLACE FUNCTION create_database_backup()
RETURNS JSONB AS $$
DECLARE
v_backup JSONB := '{}'::jsonb;
v_table_names TEXT[];
v_table_name TEXT;
v_data JSONB;
BEGIN
SELECT array_agg(table_name::TEXT)
INTO v_table_names
FROM information_schema.tables
WHERE table_schema = 'public'
AND table_type = 'BASE TABLE';

FOREACH v_table_name IN ARRAY v_table_names
LOOP
BEGIN
EXECUTE format('SELECT COALESCE(jsonb_agg(row_to_json(t)), ''[]''::jsonb) FROM %I t', v_table_name)
INTO v_data;
v_backup := jsonb_insert(v_backup, ARRAY[v_table_name], COALESCE(v_data, '[]'::jsonb));
EXCEPTION WHEN OTHERS THEN
RAISE NOTICE 'Skipping table %: %', v_table_name, SQLERRM;
END;
END LOOP;

RETURN jsonb_build_object(
'success', true,
'backup_data', v_backup,
'created_at', NOW()::text,
'version', '1.0'
);
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object(
'success', false,
'error', SQLERRM
);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION create_database_backup TO authenticated;
GRANT EXECUTE ON FUNCTION create_database_backup TO anon;
GRANT EXECUTE ON FUNCTION create_database_backup TO service_role;

-- 4. import_table_data function (enhanced with UUID support)
DROP FUNCTION IF EXISTS import_table_data(TEXT, JSONB, BOOLEAN);

CREATE OR REPLACE FUNCTION import_table_data(
p_table_name TEXT,
p_data JSONB,
p_truncate BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
result JSONB;
row_count INTEGER := 0;
skipped_count INTEGER := 0;
row_data JSONB;
col TEXT;
columns TEXT := '';
value_sql TEXT := '';
col_type TEXT;
clean_value TEXT;
is_valid_uuid BOOLEAN;
BEGIN
IF NOT EXISTS (
SELECT 1 FROM information_schema.tables
WHERE table_name = p_table_name
AND table_schema = 'public'
) THEN
RETURN jsonb_build_object(
'success', false,
'error', 'Table does not exist: ' || p_table_name
);
END IF;

IF jsonb_typeof(p_data) != 'array' THEN
RETURN jsonb_build_object(
'success', false,
'error', 'Data must be a JSON array'
);
END IF;

IF p_truncate THEN
EXECUTE format('TRUNCATE %I CASCADE', p_table_name);
END IF;

FOR row_data IN SELECT * FROM jsonb_array_elements(p_data)
LOOP
columns := '';
value_sql := '';

FOR col IN SELECT jsonb_object_keys(row_data)
LOOP
columns := columns || col || ',';

SELECT data_type INTO col_type
FROM information_schema.columns
WHERE table_name = p_table_name
AND column_name = col
AND table_schema = 'public'
LIMIT 1;

IF jsonb_typeof(row_data->col) IS NULL OR jsonb_typeof(row_data->col)::text = 'null' THEN
value_sql := value_sql || 'NULL,';

ELSIF col_type = 'uuid' THEN
clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '''', '', 'g');
is_valid_uuid := (
clean_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
OR clean_value ~ '^[0-9a-f]{8}[0-9a-f]{4}[0-9a-f]{4}[0-9a-f]{4}[0-9a-f]{12}$'
);
IF is_valid_uuid THEN
value_sql := value_sql || format('%L', lower(clean_value)) || ',';
ELSE
value_sql := value_sql || 'NULL,';
skipped_count := skipped_count + 1;
END IF;

ELSIF col_type = 'boolean' THEN
IF lower(trim(both '"' from (row_data->col)::text)) IN ('true', '1', 'yes', 'on') THEN
value_sql := value_sql || 'true,';
ELSIF lower(trim(both '"' from (row_data->col)::text)) IN ('false', '0', 'no', 'off') THEN
value_sql := value_sql || 'false,';
ELSE
value_sql := value_sql || 'NULL,';
END IF;

ELSIF col_type = 'integer' OR col_type = 'bigint' OR col_type = 'smallint' THEN
clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '[^0-9-]', '', 'g');
IF clean_value ~ '^-?[0-9]+$' THEN
value_sql := value_sql || clean_value || ',';
ELSE
value_sql := value_sql || 'NULL,';
END IF;

ELSIF col_type = 'numeric' OR col_type = 'decimal' OR col_type = 'real' OR col_type = 'double precision' THEN
clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '[^0-9.-]', '', 'g');
IF clean_value ~ '^-?[0-9]*\.?[0-9]+$' THEN
value_sql := value_sql || clean_value || ',';
ELSE
value_sql := value_sql || 'NULL,';
END IF;

ELSIF col_type = 'json' OR col_type = 'jsonb' THEN
value_sql := value_sql || format('%L', row_data->col) || ',';

ELSE
clean_value := trim(both '"' from (row_data->col)::text);
value_sql := value_sql || format('%L', clean_value) || ',';
END IF;
END LOOP;

IF length(columns) > 0 THEN
columns := RTRIM(columns, ',');
value_sql := RTRIM(value_sql, ',');

BEGIN
EXECUTE format('INSERT INTO %I (%s) VALUES (%s)', p_table_name, columns, value_sql);
row_count := row_count + 1;
EXCEPTION WHEN OTHERS THEN
skipped_count := skipped_count + 1;
RAISE NOTICE 'Skipped row due to: %', SQLERRM;
END;
END IF;
END LOOP;

result := jsonb_build_object(
'success', true,
'table_name', p_table_name,
'rows_imported', row_count,
'rows_skipped', skipped_count,
'imported_at', NOW()::text
);

RETURN result;
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object(
'success', false,
'error', 'Import failed: ' || SQLERRM
);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION import_table_data TO authenticated;
GRANT EXECUTE ON FUNCTION import_table_data TO anon;
GRANT EXECUTE ON FUNCTION import_table_data TO service_role;

-- 5. reset_transaction_data function
CREATE OR REPLACE FUNCTION reset_transaction_data()
RETURNS JSONB AS $$
DECLARE
result JSONB;
BEGIN
DELETE FROM installment_payments WHERE true;
DELETE FROM sale_items WHERE true;
DELETE FROM purchase_items WHERE true;
DELETE FROM journal_entry_items WHERE true;
DELETE FROM daily_collections WHERE true;
DELETE FROM reconciliation_records WHERE true;
DELETE FROM stock_transfer_items WHERE true;
DELETE FROM stock_count_entries WHERE true;
DELETE FROM order_request_items WHERE true;
DELETE FROM stock_transactions WHERE true;

DELETE FROM installments WHERE true;
DELETE FROM sales WHERE true;
DELETE FROM purchases WHERE true;
DELETE FROM sales_returns WHERE true;
DELETE FROM expenses WHERE true;
DELETE FROM daily_cash WHERE true;
DELETE FROM cash_handovers WHERE true;
DELETE FROM journal_entries WHERE true;
DELETE FROM daily_reconciliation WHERE true;
DELETE FROM stock_transfers WHERE true;
DELETE FROM stock_count_sessions WHERE true;
DELETE FROM order_requests WHERE true;

DELETE FROM product_stock WHERE true;
DELETE FROM products WHERE true;
DELETE FROM customers WHERE true;
DELETE FROM stores WHERE true;

INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
VALUES ('Main Store', 'main', 'REC', true);

result := jsonb_build_object(
'success', true,
'message', 'Database fully reset!',
'timestamp', NOW()::text
);
RETURN result;
EXCEPTION WHEN OTHERS THEN
BEGIN
TRUNCATE
installment_payments, installments, sale_items, sales,
purchase_items, purchases, sales_returns, expenses,
daily_cash, cash_handovers, journal_entry_items,
journal_entries, daily_reconciliation, daily_collections,
reconciliation_records, stock_transfer_items, stock_transfers,
stock_count_entries, stock_count_sessions, order_request_items,
order_requests, stock_transactions, product_stock, products,
customers, stores
CASCADE;

INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
VALUES ('Main Store', 'main', 'REC', true);

RETURN jsonb_build_object(
'success', true,
'message', 'Database reset via TRUNCATE CASCADE.',
'timestamp', NOW()::text
);
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION reset_transaction_data TO authenticated;
GRANT EXECUTE ON FUNCTION reset_transaction_data TO anon;
GRANT EXECUTE ON FUNCTION reset_transaction_data TO service_role;

-- Refresh schema cache
NOTIFY pgrst, 'reload schema';

SELECT 'Database management functions created successfully!' as status;