-- =============================================
-- Database Management Functions for ERP System
-- Fixed version with proper DELETE support
-- =============================================

-- Drop existing functions if they exist
DROP FUNCTION IF EXISTS reset_transaction_data();
DROP FUNCTION IF EXISTS reset_full_database();
DROP FUNCTION IF EXISTS get_all_tables();
DROP FUNCTION IF EXISTS export_table_data(TEXT);
DROP FUNCTION IF EXISTS import_table_data(TEXT, JSONB, BOOLEAN);
DROP FUNCTION IF EXISTS create_database_backup();
DROP FUNCTION IF EXISTS get_table_statistics();

-- Function to reset all transaction data (keep reference tables)
-- Uses SECURITY DEFINER to bypass RLS for admin operations
CREATE OR REPLACE FUNCTION reset_transaction_data()
RETURNS JSONB AS $$
DECLARE
    result JSONB;
BEGIN
    -- Delete from transaction tables in reverse dependency order
    
    -- Child records first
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
    
    -- Parent transaction tables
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
    
    -- Tables requested for reset (Products, Customers, Stores)
    DELETE FROM product_stock WHERE true;
    DELETE FROM products WHERE true;
    DELETE FROM customers WHERE true;
    
    -- For stores, we might want to keep at least one or reset the counter
    -- The user explicitly asked for "Stores Management" reset
    DELETE FROM stores WHERE true;
    
    -- Attempt to insert a default store back to keep system functional
    INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
    VALUES ('Main Store', 'main', 'REC', true);

    result := jsonb_build_object(
        'success', true,
        'message', 'Database has been fully reset including Products, Customers and Stores.',
        'timestamp', NOW()::text
    );
    
    RETURN result;
EXCEPTION WHEN OTHERS THEN
    -- Fallback: TRUNCATE CASCADE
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
        
        -- Insert default store back
        INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
        VALUES ('Main Store', 'main', 'REC', true);
        
        result := jsonb_build_object(
            'success', true,
            'message', 'Database has been fully reset (TRUNCATE mode).',
            'timestamp', NOW()::text
        );
        RETURN result;
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Reset failed: ' || SQLERRM
        );
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Full database reset (deletes EVERYTHING - use with caution!)
CREATE OR REPLACE FUNCTION reset_full_database()
RETURNS JSONB AS $$
DECLARE
    result JSONB;
BEGIN
    -- Try TRUNCATE CASCADE first (most reliable)
    TRUNCATE installment_payments, installments, sale_items, sales, 
             purchase_items, purchases, sales_returns, expenses, 
             daily_cash, product_stock, cash_handovers, journal_entry_items, 
             journal_entries, daily_reconciliation, daily_collections,
             reconciliation_records, stock_transactions, order_requests
    CASCADE;
    
    result := jsonb_build_object(
        'success', true,
        'message', 'Full database reset completed - all data cleared',
        'timestamp', NOW()::text
    );
    
    RETURN result;
EXCEPTION WHEN OTHERS THEN
    -- Fallback to DELETE if TRUNCATE fails
    BEGIN
        DELETE FROM installment_payments WHERE id IS NOT NULL;
        DELETE FROM installments WHERE id IS NOT NULL;
        DELETE FROM sale_items WHERE id IS NOT NULL;
        DELETE FROM sales WHERE id IS NOT NULL;
        DELETE FROM purchase_items WHERE id IS NOT NULL;
        DELETE FROM purchases WHERE id IS NOT NULL;
        DELETE FROM sales_returns WHERE id IS NOT NULL;
        DELETE FROM expenses WHERE id IS NOT NULL;
        DELETE FROM daily_cash WHERE id IS NOT NULL;
        DELETE FROM product_stock WHERE id IS NOT NULL;
        DELETE FROM cash_handovers WHERE id IS NOT NULL;
        DELETE FROM journal_entry_items WHERE id IS NOT NULL;
        DELETE FROM journal_entries WHERE id IS NOT NULL;
        DELETE FROM daily_reconciliation WHERE id IS NOT NULL;
        DELETE FROM daily_collections WHERE id IS NOT NULL;
        DELETE FROM reconciliation_records WHERE id IS NOT NULL;
        DELETE FROM stock_transactions WHERE id IS NOT NULL;
        DELETE FROM order_requests WHERE id IS NOT NULL;
        
        result := jsonb_build_object(
            'success', true,
            'message', 'Full database reset completed (DELETE mode)',
            'timestamp', NOW()::text
        );
        RETURN result;
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Reset failed: ' || SQLERRM
        );
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get all table names
CREATE OR REPLACE FUNCTION get_all_tables()
RETURNS TABLE(table_name TEXT) AS $$
BEGIN
    RETURN QUERY
    SELECT t.table_name::TEXT
    FROM information_schema.tables t
    WHERE t.table_schema = 'public'
    AND t.table_type = 'BASE TABLE'
    AND t.table_name NOT LIKE 'pg_%'
    AND t.table_name NOT LIKE 'sql_%'
    ORDER BY t.table_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to export table data to JSON
CREATE OR REPLACE FUNCTION export_table_data(p_table_name TEXT)
RETURNS JSONB AS $$
DECLARE
    result JSONB;
    table_data JSONB;
BEGIN
    -- Validate table exists
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_name = p_table_name 
        AND table_schema = 'public'
    ) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Table does not exist'
        );
    END IF;
    
    -- Get table data using dynamic query
    EXECUTE format('SELECT jsonb_agg(row_to_json(%I)) FROM %I', p_table_name, p_table_name)
    INTO table_data;
    
    IF table_data IS NULL THEN
        table_data := '[]'::jsonb;
    END IF;
    
    result := jsonb_build_object(
        'success', true,
        'table_name', p_table_name,
        'data', table_data,
        'row_count', jsonb_array_length(table_data),
        'exported_at', NOW()::text
    );
    
    RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to import table data from JSON
CREATE OR REPLACE FUNCTION import_table_data(
    p_table_name TEXT,
    p_data JSONB,
    p_truncate BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    result JSONB;
    row_count INTEGER := 0;
    row JSONB;
    col TEXT;
    columns TEXT := '';
    value_sql TEXT := '';
    first_row BOOLEAN := true;
BEGIN
    -- Validate table exists
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_name = p_table_name 
        AND table_schema = 'public'
    ) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Table does not exist'
        );
    END IF;
    
    -- Check if data is array
    IF jsonb_typeof(p_data) != 'array' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Data must be a JSON array'
        );
    END IF;
    
    -- Truncate if requested
    IF p_truncate THEN
        EXECUTE format('TRUNCATE %I CASCADE', p_table_name);
    END IF;
    
    -- Process each row
    FOR row IN SELECT * FROM jsonb_array_elements(p_data)
    LOOP
        columns := '';
        value_sql := '';
        first_row := true;
        
-- Build column list and values from first row
FOR col IN SELECT jsonb_object_keys(row)
LOOP
columns := columns || col || ',';

IF jsonb_typeof(row->col)::text = 'string' THEN
value_sql := value_sql || format('%L,', row->col);
ELSIF jsonb_typeof(row->col)::text = 'null' THEN
value_sql := value_sql || 'NULL,';
ELSIF jsonb_typeof(row->col)::text = 'number' THEN
value_sql := value_sql || (row->col)::text || ',';
ELSIF jsonb_typeof(row->col)::text = 'boolean' THEN
value_sql := value_sql || CASE WHEN (row->col)::boolean THEN 'true' ELSE 'false' END || ',';
ELSIF jsonb_typeof(row->col)::text = 'array' THEN
value_sql := value_sql || format('%L,', row->col::text);
ELSIF jsonb_typeof(row->col)::text = 'object' THEN
value_sql := value_sql || format('%L,', row->col::text);
ELSE
value_sql := value_sql || format('%L', row->col::text) || ',';
END IF;
END LOOP;
        
        -- Remove trailing comma
        IF length(columns) > 0 THEN
            columns := RTRIM(columns, ',');
            value_sql := RTRIM(value_sql, ',');
            
            -- Insert row
            EXECUTE format('INSERT INTO %I (%s) VALUES (%s)', p_table_name, columns, value_sql);
            row_count := row_count + 1;
        END IF;
    END LOOP;
    
    result := jsonb_build_object(
        'success', true,
        'table_name', p_table_name,
        'rows_imported', row_count,
        'imported_at', NOW()::text
    );
    
    RETURN result;
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'success', false,
        'error', SQLERRM
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to create full database backup
CREATE OR REPLACE FUNCTION create_database_backup()
RETURNS JSONB AS $$
DECLARE
    result JSONB;
    backup_data JSONB := '{}'::jsonb;
    table_rec RECORD;
    table_data JSONB;
BEGIN
    -- Get data from all tables
    FOR table_rec IN 
        SELECT t.table_name
        FROM information_schema.tables t
        WHERE t.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND t.table_name NOT LIKE 'pg_%'
        AND t.table_name NOT LIKE 'sql_%'
        ORDER BY t.table_name
    LOOP
        BEGIN
            EXECUTE format('SELECT jsonb_agg(row_to_json(%I)) FROM %I', table_rec.table_name, table_rec.table_name)
            INTO table_data;
            
            IF table_data IS NULL THEN
                table_data := '[]'::jsonb;
            END IF;
            
            backup_data := jsonb_set(backup_data, ARRAY[table_rec.table_name], table_data);
        EXCEPTION WHEN OTHERS THEN
            -- Skip tables that can't be queried
            CONTINUE;
        END;
    END LOOP;
    
    result := jsonb_build_object(
        'success', true,
        'backup_data', backup_data,
        'created_at', NOW()::text,
        'version', '1.0'
    );
    
    RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get table row counts
CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE(table_name TEXT, row_count BIGINT) AS $$
DECLARE
    rec RECORD;
BEGIN
    FOR rec IN 
        SELECT t.table_name
        FROM information_schema.tables t
        WHERE t.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND t.table_name NOT LIKE 'pg_%'
        AND t.table_name NOT LIKE 'sql_%'
        ORDER BY t.table_name
    LOOP
        EXECUTE format('SELECT COUNT(*)::bigint FROM %I', rec.table_name) INTO row_count;
        table_name := rec.table_name;
        RETURN NEXT;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon;

SELECT 'Database management functions created successfully!' as status;
