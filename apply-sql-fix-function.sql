-- =============================================
-- Function to apply SQL fix scripts
-- This allows running SQL fixes from the frontend
-- =============================================

-- Drop existing function if exists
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
            UPDATE stores 
            SET 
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

    WHEN 'fix_process_sale_function' THEN
        BEGIN
            DROP FUNCTION IF EXISTS process_sale_with_accounting(
                VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB, 
                VARCHAR, UUID, DATE, INTEGER
            );

            CREATE OR REPLACE FUNCTION process_sale_with_accounting(
                p_sale_type VARCHAR(20),
                p_total_amount DECIMAL(12,2),
                p_down_payment DECIMAL(12,2),
                p_amount_received DECIMAL(12,2),
                p_customer_id UUID,
                p_customer_name VARCHAR(200),
                p_store_id UUID,
                p_items JSONB,
                p_payment_method VARCHAR(20) DEFAULT NULL,
                p_created_by UUID DEFAULT NULL,
                p_due_date DATE DEFAULT NULL,
                p_months INTEGER DEFAULT 1
            )
            RETURNS UUID AS $$
            DECLARE
                v_sale_id UUID;
                v_invoice_number VARCHAR(50);
                v_item JSONB;
            BEGIN
                v_invoice_number := 'SALE-' || TO_CHAR(NOW(), 'YYYYMMDD-HH24MISS');
                
                INSERT INTO sales (
                    invoice_number, sale_type, customer_id, customer_name,
                    total_amount, paid_amount, remaining_amount, down_payment,
                    status, store_id, created_by
                ) VALUES (
                    v_invoice_number, p_sale_type, p_customer_id, p_customer_name,
                    p_total_amount,
                    CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
                    CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
                    CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
                    CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
                    p_store_id, p_created_by
                ) RETURNING id INTO v_sale_id;
                
                FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
                    INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, total_price)
                    VALUES (v_sale_id, (v_item->>'product_id')::uuid, v_item->>'product_name', (v_item->>'qty')::integer, (v_item->>'price')::decimal, (v_item->>'subtotal')::decimal);
                END LOOP;
                
                RETURN v_sale_id;
            EXCEPTION WHEN OTHERS THEN
                RAISE;
            END;
            $$ LANGUAGE plpgsql;

            GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO authenticated;
            GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO anon;

            v_success := true;
            v_message := 'process_sale_with_accounting function updated successfully!';
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Error updating process_sale_with_accounting: ' || SQLERRM;
        END;

    WHEN 'fix_cash_invoice_daily_reset' THEN
        BEGIN
            -- Fix BOTH get_invoice_number_preview AND process_sale_with_accounting
            -- to use daily reset with local timezone
            
            -- Ensure stores table has required columns
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_prefix VARCHAR(10) DEFAULT 'C';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS laypay_prefix VARCHAR(10) DEFAULT 'N';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS last_cash_date DATE;
            
            -- Update existing stores
            UPDATE stores 
            SET 
                cash_prefix = COALESCE(cash_prefix, 'C'),
                laypay_prefix = COALESCE(laypay_prefix, 'N'),
                cash_daily_counter = COALESCE(cash_daily_counter, 1),
                laybuy_counter = COALESCE(laybuy_counter, 1)
            WHERE cash_prefix IS NULL OR laypay_prefix IS NULL;

            -- Fix get_invoice_number_preview
            DROP FUNCTION IF EXISTS get_invoice_number_preview(TEXT, UUID);

            CREATE OR REPLACE FUNCTION get_invoice_number_preview(
                p_sale_type TEXT DEFAULT 'installment',
                p_store_id UUID DEFAULT NULL
            )
            RETURNS TEXT
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = public
            AS $$
            DECLARE
                v_max_num INTEGER;
                v_next_num INTEGER;
                v_result TEXT;
                v_cash_prefix VARCHAR(10);
                v_laypay_prefix VARCHAR(10);
                v_date_str VARCHAR(8);
                v_today_date DATE;
                v_max_invoice TEXT;
            BEGIN
                IF p_store_id IS NOT NULL THEN
                    SELECT COALESCE(cash_prefix, 'C'), COALESCE(laypay_prefix, 'N')
                    INTO v_cash_prefix, v_laypay_prefix
                    FROM stores WHERE id = p_store_id;
                ELSE
                    v_cash_prefix := 'C';
                    v_laypay_prefix := 'N';
                END IF;
                
                v_today_date := (NOW() AT TIME ZONE 'Africa/Windhoek')::DATE;
                v_date_str := TO_CHAR(v_today_date, 'DDMMYYYY');
                
                IF p_sale_type = 'installment' THEN
                    SELECT COALESCE(MAX(
                        CASE 
                            WHEN invoice_number ~ ('^' || v_laypay_prefix || '[0-9]{5}$')
                            THEN SUBSTRING(invoice_number FROM LENGTH(v_laypay_prefix)+1 FOR 5)::INTEGER
                            ELSE 0
                        END
                    ), 0) INTO v_max_num FROM sales;
                    
                    v_next_num := v_max_num + 1;
                    v_result := v_laypay_prefix || LPAD(v_next_num::TEXT, 5, '0');
                ELSE
                    SELECT COALESCE(MAX(invoice_number), NULL) INTO v_max_invoice
                    FROM sales 
                    WHERE sale_type = 'cash'
                      AND invoice_number LIKE v_cash_prefix || v_date_str || '%';
                    
                    IF v_max_invoice IS NOT NULL THEN
                        v_max_num := SUBSTRING(v_max_invoice FROM LENGTH(v_max_invoice)-3 FOR 4)::INTEGER;
                    ELSE
                        v_max_num := 0;
                    END IF;
                    
                    v_next_num := v_max_num + 1;
                    v_result := v_cash_prefix || v_date_str || LPAD(v_next_num::TEXT, 4, '0');
                END IF;
                
                RETURN v_result;
            END;
            $$;

            GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO anon;
            GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO authenticated;
            GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO service_role;

            -- Fix process_sale_with_accounting
            DROP FUNCTION IF EXISTS process_sale_with_accounting(
                VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB,
                VARCHAR, UUID, DATE, INTEGER
            );

            CREATE FUNCTION process_sale_with_accounting(
                p_sale_type VARCHAR(20),
                p_total_amount DECIMAL(12,2),
                p_down_payment DECIMAL(12,2),
                p_amount_received DECIMAL(12,2),
                p_customer_id UUID,
                p_customer_name VARCHAR(200),
                p_store_id UUID,
                p_items JSONB,
                p_payment_method VARCHAR(20) DEFAULT NULL,
                p_created_by UUID DEFAULT NULL,
                p_due_date DATE DEFAULT NULL,
                p_months INTEGER DEFAULT 1
            )
            RETURNS UUID
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = public
            AS $$
            DECLARE
                v_sale_id UUID;
                v_invoice_number VARCHAR(50);
                v_cash_surplus_id UUID;
                v_change_amount DECIMAL(12,2);
                v_item JSONB;
                v_cash_prefix VARCHAR(10);
                v_laypay_prefix VARCHAR(10);
                v_daily_counter INTEGER;
                v_laybuy_counter INTEGER;
                v_date_str VARCHAR(8);
                v_today DATE;
                v_last_cash_date DATE;
            BEGIN
                v_today := (NOW() AT TIME ZONE 'Africa/Windhoek')::DATE;
                v_date_str := TO_CHAR(v_today, 'DDMMYYYY');
                
                IF p_store_id IS NOT NULL THEN
                    SELECT 
                        COALESCE(cash_prefix, 'C'), 
                        COALESCE(laypay_prefix, 'N'), 
                        COALESCE(cash_daily_counter, 1), 
                        COALESCE(laybuy_counter, 1),
                        last_cash_date
                    INTO v_cash_prefix, v_laypay_prefix, v_daily_counter, v_laybuy_counter, v_last_cash_date
                    FROM stores WHERE id = p_store_id;
                    
                    IF v_last_cash_date IS NULL OR v_last_cash_date <> v_today THEN
                        v_daily_counter := 1;
                    END IF;
                ELSE
                    v_cash_prefix := 'C';
                    v_laypay_prefix := 'N';
                    v_daily_counter := 1;
                    v_laybuy_counter := 1;
                END IF;
                
                IF p_sale_type = 'cash' THEN
                    v_invoice_number := v_cash_prefix || v_date_str || LPAD(v_daily_counter::text, 4, '0');
                    
                    UPDATE stores SET 
                        cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
                        last_cash_date = v_today
                    WHERE id = p_store_id;
                ELSE
                    v_invoice_number := v_laypay_prefix || LPAD(v_laybuy_counter::text, 5, '0');
                    UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1 WHERE id = p_store_id;
                END IF;
                
                INSERT INTO sales (
                    invoice_number, sale_type, customer_id, customer_name,
                    total_amount, paid_amount, remaining_amount, down_payment,
                    status, store_id, created_by
                ) VALUES (
                    v_invoice_number, p_sale_type, p_customer_id, p_customer_name,
                    p_total_amount,
                    CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
                    CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
                    CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
                    CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
                    p_store_id, p_created_by
                ) RETURNING id INTO v_sale_id;
                
                FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
                    INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, total_price)
                    VALUES (v_sale_id, (v_item->>'product_id')::uuid, v_item->>'product_name', (v_item->>'qty')::integer, (v_item->>'price')::decimal, (v_item->>'subtotal')::decimal);
                END LOOP;
                
                IF p_sale_type = 'cash' AND p_amount_received IS NOT NULL AND p_amount_received > p_total_amount THEN
                    v_change_amount := p_amount_received - p_total_amount;
                    IF v_change_amount > 0 THEN
                        INSERT INTO cash_surplus (sale_id, customer_id, original_amount, due_amount, surplus_amount, payment_method, status, branch_id)
                        VALUES (v_sale_id, p_customer_id, p_amount_received, p_total_amount, v_change_amount, 'cash', 'active', p_store_id) RETURNING id INTO v_cash_surplus_id;
                    END IF;
                END IF;
                
                RETURN v_sale_id;
            EXCEPTION WHEN OTHERS THEN
                RAISE;
            END;
            $$;

            GRANT EXECUTE ON FUNCTION process_sale_with_accounting(VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB, VARCHAR, UUID, DATE, INTEGER) TO authenticated;
            GRANT EXECUTE ON FUNCTION process_sale_with_accounting(VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB, VARCHAR, UUID, DATE, INTEGER) TO anon;

            v_success := true;
            v_message := 'Complete cash invoice daily reset fix applied! Both preview and save functions now reset daily.';
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Error fixing cash invoice daily reset: ' || SQLERRM;
        END;

    WHEN 'fix_database_reset' THEN
        BEGIN
            CREATE OR REPLACE FUNCTION reset_transaction_data()
            RETURNS JSONB AS $$
            DECLARE
                result JSONB;
            BEGIN
                -- 1. Transactions - Dependents first
                DELETE FROM installment_payments WHERE true;
                DELETE FROM sale_items WHERE true;
                DELETE FROM purchase_items WHERE true;
                DELETE FROM journal_entry_items WHERE true;
                DELETE FROM stock_transfer_items WHERE true;
                DELETE FROM stock_count_entries WHERE true;
                DELETE FROM order_request_items WHERE true;
                DELETE FROM daily_collections WHERE true;
                DELETE FROM reconciliation_records WHERE true;
                DELETE FROM stock_transactions WHERE true;
                
                -- 2. Transactions - Parents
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
                
                -- 3. Core Data requested for reset
                DELETE FROM product_stock WHERE true;
                DELETE FROM products WHERE true;
                DELETE FROM customers WHERE true;
                DELETE FROM stores WHERE true;
                
                -- 4. Re-insert default store
                INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
                VALUES ('Main Store', 'main', 'REC', true);

                result := jsonb_build_object(
                    'success', true,
                    'message', 'Database fully reset! Products, Customers, Transfers and Stores cleared.',
                    'timestamp', NOW()::text
                );
                RETURN result;
            EXCEPTION WHEN OTHERS THEN
                -- Try TRUNCATE as fallback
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

            v_success := true;
            v_message := 'Database reset function updated successfully!';
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Error updating reset function: ' || SQLERRM;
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
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION apply_sql_fix TO authenticated;
GRANT EXECUTE ON FUNCTION apply_sql_fix TO anon;

SELECT 'apply_sql_fix function created successfully!' as status;
