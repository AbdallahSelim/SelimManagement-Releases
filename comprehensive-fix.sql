-- =============================================
-- Comprehensive Fix for Order Requests and Database Issues
-- Run this in Supabase SQL Editor
-- =============================================

-- 1. First, drop and recreate order_requests table to ensure clean state
DROP TABLE IF EXISTS order_request_items CASCADE;
DROP TABLE IF EXISTS order_requests CASCADE;

-- Create order_requests table
CREATE TABLE IF NOT EXISTS order_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    notes TEXT,
    requested_by UUID,
    approved_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    approved_at TIMESTAMP WITH TIME ZONE
);

-- Create order_request_items table
CREATE TABLE IF NOT EXISTS order_request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_request_id UUID REFERENCES order_requests(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost DECIMAL(10,2) DEFAULT 0
);

-- Enable RLS
ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_request_items ENABLE ROW LEVEL SECURITY;

-- RLS Policies for order_requests (allow all authenticated users)
DROP POLICY IF EXISTS "Anyone can view order_requests" ON order_requests;
DROP POLICY IF EXISTS "Anyone can insert order_requests" ON order_requests;
DROP POLICY IF EXISTS "Anyone can update order_requests" ON order_requests;
DROP POLICY IF EXISTS "Order requests view policy" ON order_requests;
DROP POLICY IF EXISTS "Order requests insert policy" ON order_requests;
DROP POLICY IF EXISTS "Order requests update policy" ON order_requests;

CREATE POLICY "Order requests view policy" ON order_requests
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Order requests insert policy" ON order_requests
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Order requests update policy" ON order_requests
    FOR UPDATE USING (auth.role() = 'authenticated');

-- RLS Policies for order_request_items
DROP POLICY IF EXISTS "Anyone can view order_request_items" ON order_request_items;
DROP POLICY IF EXISTS "Anyone can insert order_request_items" ON order_request_items;
DROP POLICY IF EXISTS "Anyone can update order_request_items" ON order_request_items;
DROP POLICY IF EXISTS "Anyone can delete order_request_items" ON order_request_items;
DROP POLICY IF EXISTS "Order request items view policy" ON order_request_items;
DROP POLICY IF EXISTS "Order request items insert policy" ON order_request_items;
DROP POLICY IF EXISTS "Order request items update policy" ON order_request_items;
DROP POLICY IF EXISTS "Order request items delete policy" ON order_request_items;

CREATE POLICY "Order request items view policy" ON order_request_items
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Order request items insert policy" ON order_request_items
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Order request items update policy" ON order_request_items
    FOR UPDATE USING (auth.role() = 'authenticated');

CREATE POLICY "Order request items delete policy" ON order_request_items
    FOR DELETE USING (auth.role() = 'authenticated');

-- Add indexes
DROP INDEX IF EXISTS idx_order_requests_store_id;
DROP INDEX IF EXISTS idx_order_requests_status;
DROP INDEX IF EXISTS idx_order_requests_requested_by;
DROP INDEX IF EXISTS idx_order_request_items_order_request_id;
DROP INDEX IF EXISTS idx_order_request_items_product_id;

CREATE INDEX idx_order_requests_store_id ON order_requests(store_id);
CREATE INDEX idx_order_requests_status ON order_requests(status);
CREATE INDEX idx_order_requests_requested_by ON order_requests(requested_by);
CREATE INDEX idx_order_request_items_order_request_id ON order_request_items(order_request_id);
CREATE INDEX idx_order_request_items_product_id ON order_request_items(product_id);

-- 2. Create the get_next_order_request_number function
DROP FUNCTION IF EXISTS get_next_order_request_number();

CREATE OR REPLACE FUNCTION get_next_order_request_number()
RETURNS TEXT AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM order_requests
    WHERE request_number LIKE 'OR-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'OR-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_order_request_number() TO authenticated;
GRANT EXECUTE ON FUNCTION get_next_order_request_number() TO anon;
GRANT EXECUTE ON FUNCTION get_next_order_request_number() TO service_role;

-- 3. Create get_next_purchase_invoice_number function
DROP FUNCTION IF EXISTS get_next_purchase_invoice_number();

CREATE OR REPLACE FUNCTION get_next_purchase_invoice_number()
RETURNS TEXT AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM purchases
    WHERE invoice_number LIKE 'PUR-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'PUR-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_purchase_invoice_number() TO authenticated;
GRANT EXECUTE ON FUNCTION get_next_purchase_invoice_number() TO anon;
GRANT EXECUTE ON FUNCTION get_next_purchase_invoice_number() TO service_role;

-- 4. Create get_next_sale_invoice_number function
DROP FUNCTION IF EXISTS get_next_sale_invoice_number();

CREATE OR REPLACE FUNCTION get_next_sale_invoice_number()
RETURNS TEXT AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM sales
    WHERE invoice_number LIKE 'INV-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'INV-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_sale_invoice_number() TO authenticated;
GRANT EXECUTE ON FUNCTION get_next_sale_invoice_number() TO anon;
GRANT EXECUTE ON FUNCTION get_next_sale_invoice_number() TO service_role;

-- 5. Fix the apply_sql_fix function (this was causing the CASE/WHEN error)
DROP FUNCTION IF EXISTS apply_sql_fix(TEXT);

CREATE OR REPLACE FUNCTION apply_sql_fix(
    p_fix_name TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_result JSONB;
    v_success BOOLEAN := false;
    v_message TEXT := '';
BEGIN
    -- Apply different fixes based on the fix name
    -- Using simple CASE expression
    CASE p_fix_name
    WHEN 'fix_stores_invoice_columns' THEN
        BEGIN
            -- Add cash_invoice_prefix column
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'stores' AND column_name = 'cash_invoice_prefix') THEN
                ALTER TABLE stores ADD COLUMN cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
            END IF;

            -- Add laybuy_invoice_prefix column
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'stores' AND column_name = 'laybuy_invoice_prefix') THEN
                ALTER TABLE stores ADD COLUMN laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';
            END IF;

            -- Add cash_daily_counter column
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'stores' AND column_name = 'cash_daily_counter') THEN
                ALTER TABLE stores ADD COLUMN cash_daily_counter INTEGER DEFAULT 1;
            END IF;

            -- Add laybuy_counter column
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'stores' AND column_name = 'laybuy_counter') THEN
                ALTER TABLE stores ADD COLUMN laybuy_counter INTEGER DEFAULT 1;
            END IF;

            -- Add last_cash_date column
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'stores' AND column_name = 'last_cash_date') THEN
                ALTER TABLE stores ADD COLUMN last_cash_date DATE;
            END IF;

            -- Update existing stores with default values
            UPDATE stores SET
                cash_invoice_prefix = COALESCE(cash_invoice_prefix, 'C'),
                laybuy_invoice_prefix = COALESCE(laybuy_invoice_prefix, 'N'),
                cash_daily_counter = COALESCE(cash_daily_counter, 1),
                laybuy_counter = COALESCE(laybuy_counter, 1)
            WHERE cash_invoice_prefix IS NULL
                OR laybuy_invoice_prefix IS NULL
                OR cash_daily_counter IS NULL
                OR laybuy_counter IS NULL;

            v_success := true;
            v_message := 'Stores invoice columns added successfully!';
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Error adding stores columns: ' || SQLERRM;
        END;

    WHEN 'fix_products_bulk_columns' THEN
        BEGIN
            -- Add bulk_price column if it doesn't exist
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'products' AND column_name = 'bulk_price') THEN
                ALTER TABLE products ADD COLUMN bulk_price DECIMAL(10,2) DEFAULT 0;
            END IF;

            -- Add min_qty_for_discount column if it doesn't exist
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'products' AND column_name = 'min_qty_for_discount') THEN
                ALTER TABLE products ADD COLUMN min_qty_for_discount INTEGER DEFAULT 1;
            END IF;

            v_success := true;
            v_message := 'Products bulk pricing columns added successfully!';
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Error adding products columns: ' || SQLERRM;
        END;

    WHEN 'fix_database_reset' THEN
        BEGIN
            -- Just update the message, actual function will be created separately
            v_success := true;
            v_message := 'Database reset fix queued - run fix-database-reset-function.sql separately';
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Error in database reset fix: ' || SQLERRM;
        END;

    WHEN 'fix_all_sales_issues' THEN
        BEGIN
            -- Add missing columns to sales table
            ALTER TABLE sales ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;
            ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50);

            v_success := true;
            v_message := 'Sales issues fixed successfully!';
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Error fixing sales issues: ' || SQLERRM;
        END;

    ELSE
        v_message := 'Unknown fix: ' || p_fix_name;
    END CASE;

    -- Return result
    v_result := jsonb_build_object(
        'success', v_success,
        'message', v_message,
        'fix_name', p_fix_name
    );

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION apply_sql_fix TO authenticated;
GRANT EXECUTE ON FUNCTION apply_sql_fix TO anon;
GRANT EXECUTE ON FUNCTION apply_sql_fix TO service_role;

-- 6. Fix import_table_data function if it has issues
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
    row_data JSONB;
    col TEXT;
    columns TEXT := '';
    value_sql TEXT := '';
BEGIN
    -- Validate table exists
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
    FOR row_data IN SELECT * FROM jsonb_array_elements(p_data)
    LOOP
        columns := '';
        value_sql := '';

        -- Build column list and values
        FOR col IN SELECT jsonb_object_keys(row_data)
        LOOP
            columns := columns || col || ',';

            -- Handle different JSON types properly
            IF jsonb_typeof(row_data->col) IS NULL THEN
                value_sql := value_sql || 'NULL,';
            ELSIF jsonb_typeof(row_data->col)::text = 'string' THEN
                value_sql := value_sql || format('%L,', row_data->col);
            ELSIF jsonb_typeof(row_data->col)::text = 'number' THEN
                value_sql := value_sql || (row_data->col)::text || ',';
            ELSIF jsonb_typeof(row_data->col)::text = 'boolean' THEN
                value_sql := value_sql || CASE WHEN (row_data->col)::boolean THEN 'true' ELSE 'false' END || ',';
            ELSIF jsonb_typeof(row_data->col)::text = 'array' THEN
                value_sql := value_sql || format('%L,', (row_data->col)::text);
            ELSIF jsonb_typeof(row_data->col)::text = 'object' THEN
                value_sql := value_sql || format('%L,', (row_data->col)::text);
            ELSE
                value_sql := value_sql || format('%L', (row_data->col)::text) || ',';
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
        'error', 'Import failed: ' || SQLERRM
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION import_table_data TO authenticated;
GRANT EXECUTE ON FUNCTION import_table_data TO anon;
GRANT EXECUTE ON FUNCTION import_table_data TO service_role;

-- 7. Fix user_profiles table if needed
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON user_profiles;
DROP POLICY IF EXISTS "Users can view all profiles" ON user_profiles;
DROP POLICY IF EXISTS "Service role can view all profiles" ON user_profiles;

CREATE POLICY "Users can view own profile" ON user_profiles
    FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Service role can view all profiles" ON user_profiles
    FOR SELECT USING (auth.role() = 'service_role');

-- 8. Ensure all necessary grants
GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO authenticated, anon, service_role;

-- 9. Refresh the schema cache
NOTIFY pgrst, 'reload schema';

-- 10. Create reset_transaction_data function separately (cannot be inside CASE)
DROP FUNCTION IF EXISTS reset_transaction_data();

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

SELECT 'All fixes applied successfully!' as status;