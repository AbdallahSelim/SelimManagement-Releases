-- =============================================
-- Part 3: Database Management Functions
-- Run this third
-- =============================================

-- Reset transaction data function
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

-- Import table data function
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

        IF length(columns) > 0 THEN
            columns := RTRIM(columns, ',');
            value_sql := RTRIM(value_sql, ',');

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

-- Create simplified apply_sql_fix that only handles basic fixes
DROP FUNCTION IF EXISTS apply_sql_fix(TEXT);

CREATE OR REPLACE FUNCTION apply_sql_fix(p_fix_name TEXT)
RETURNS JSONB AS $$
DECLARE
    v_result JSONB;
    v_success BOOLEAN := false;
    v_message TEXT := '';
BEGIN
    IF p_fix_name = 'fix_stores_invoice_columns' THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'cash_invoice_prefix') THEN
            ALTER TABLE stores ADD COLUMN cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'laybuy_invoice_prefix') THEN
            ALTER TABLE stores ADD COLUMN laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'cash_daily_counter') THEN
            ALTER TABLE stores ADD COLUMN cash_daily_counter INTEGER DEFAULT 1;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'laybuy_counter') THEN
            ALTER TABLE stores ADD COLUMN laybuy_counter INTEGER DEFAULT 1;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'last_cash_date') THEN
            ALTER TABLE stores ADD COLUMN last_cash_date DATE;
        END IF;
        UPDATE stores SET
            cash_invoice_prefix = COALESCE(cash_invoice_prefix, 'C'),
            laybuy_invoice_prefix = COALESCE(laybuy_invoice_prefix, 'N'),
            cash_daily_counter = COALESCE(cash_daily_counter, 1),
            laybuy_counter = COALESCE(laybuy_counter, 1)
        WHERE cash_invoice_prefix IS NULL OR laybuy_invoice_prefix IS NULL;
        v_success := true;
        v_message := 'Stores invoice columns added!';

    ELSIF p_fix_name = 'fix_products_bulk_columns' THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'bulk_price') THEN
            ALTER TABLE products ADD COLUMN bulk_price DECIMAL(10,2) DEFAULT 0;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'min_qty_for_discount') THEN
            ALTER TABLE products ADD COLUMN min_qty_for_discount INTEGER DEFAULT 1;
        END IF;
        v_success := true;
        v_message := 'Products bulk pricing columns added!';

    ELSIF p_fix_name = 'fix_all_sales_issues' THEN
        ALTER TABLE sales ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;
        ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50);
        v_success := true;
        v_message := 'Sales issues fixed!';

    ELSE
        v_message := 'Unknown fix: ' || p_fix_name;
    END IF;

    v_result := jsonb_build_object(
        'success', v_success,
        'message', v_message,
        'fix_name', p_fix_name
    );

    RETURN v_result;
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'success', false,
        'message', 'Error: ' || SQLERRM,
        'fix_name', p_fix_name
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION apply_sql_fix TO authenticated;
GRANT EXECUTE ON FUNCTION apply_sql_fix TO anon;
GRANT EXECUTE ON FUNCTION apply_sql_fix TO service_role;

-- Grants
GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO authenticated, anon, service_role;

NOTIFY pgrst, 'reload schema';

SELECT 'Part 3 complete: Database management functions created' as status;