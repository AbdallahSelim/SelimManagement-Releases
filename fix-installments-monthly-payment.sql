-- =============================================
-- Fix: Add monthly_payment column alias to installments table
-- The RPC function uses monthly_payment but the table has installment_amount
-- This adds the missing column if it doesn't exist
-- =============================================

-- Add monthly_payment column if it doesn't exist (as an alias for installment_amount)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'installments' AND column_name = 'monthly_payment'
    ) THEN
        -- Option 1: Add the column as a computed/generated column
        -- ALTER TABLE installments ADD COLUMN monthly_payment DECIMAL(12,2) GENERATED ALWAYS AS (installment_amount) STORED;
        
        -- Option 2: Simply add the column (simpler, more compatible)
        ALTER TABLE installments ADD COLUMN monthly_payment DECIMAL(12,2);
        
        -- Copy existing data from installment_amount to monthly_payment
        UPDATE installments SET monthly_payment = installment_amount WHERE monthly_payment IS NULL;
        
        RAISE NOTICE 'Added monthly_payment column to installments table';
    ELSE
        RAISE NOTICE 'monthly_payment column already exists';
    END IF;
END $$;

-- Now update the process_sale_with_accounting function to use installment_amount (the correct column)
-- This is the corrected version that avoids the monthly_payment column error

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
    v_journal_entry_id UUID;
    v_cash_surplus_id UUID;
    v_change_amount DECIMAL(12,2);
    
    v_cash_account_id UUID;
    v_sales_revenue_account_id UUID;
    v_receivables_account_id UUID;
    v_surplus_account_id UUID;
    v_inventory_account_id UUID;
    v_cogs_account_id UUID;
    
    v_item JSONB;
    v_line_number INTEGER := 1;
    v_items_array JSONB := jsonb_build_array();
    v_total_cogs DECIMAL(12,2) := 0;
    
BEGIN
    -- 1. Generate invoice number
    DECLARE
        v_cash_prefix VARCHAR(5) DEFAULT 'C';
        v_laybuy_prefix VARCHAR(5) DEFAULT 'N';
        v_daily_counter INTEGER;
        v_laybuy_counter INTEGER;
        v_date_str VARCHAR(8);
        v_today DATE;
        v_last_cash_date DATE;
    BEGIN
        v_today := CURRENT_DATE;
        v_date_str := TO_CHAR(v_today, 'DDMMYYYY');
        
        IF p_store_id IS NOT NULL THEN
            SELECT 
                COALESCE(cash_invoice_prefix, 'C'), 
                COALESCE(laybuy_invoice_prefix, 'N'), 
                COALESCE(cash_daily_counter, 1), 
                COALESCE(laybuy_counter, 1),
                last_cash_date
            INTO v_cash_prefix, v_laybuy_prefix, v_daily_counter, v_laybuy_counter, v_last_cash_date
            FROM stores WHERE id = p_store_id;
            
            IF v_last_cash_date IS NULL OR v_last_cash_date <> v_today THEN
                v_daily_counter := 1;
            END IF;
        END IF;
        
        IF p_sale_type = 'cash' THEN
            v_invoice_number := v_cash_prefix || v_date_str || '-' || LPAD(v_daily_counter::text, 4, '0');
            UPDATE stores SET 
                cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
                last_cash_date = v_today
            WHERE id = p_store_id;
        ELSE
            v_invoice_number := v_laybuy_prefix || '-' || LPAD(v_laybuy_counter::text, 5, '0');
            UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1 WHERE id = p_store_id;
        END IF;
    END;
    
    -- 2. Get GL account IDs
    SELECT id INTO v_cash_account_id FROM chart_of_accounts WHERE account_code = '1102' LIMIT 1;
    SELECT id INTO v_sales_revenue_account_id FROM chart_of_accounts WHERE account_code = '4101' LIMIT 1;
    SELECT id INTO v_receivables_account_id FROM chart_of_accounts WHERE account_code = '1101' LIMIT 1;
    SELECT id INTO v_surplus_account_id FROM chart_of_accounts WHERE account_code = '4450' LIMIT 1;
    SELECT id INTO v_inventory_account_id FROM chart_of_accounts WHERE account_code = '1201' LIMIT 1;
    SELECT id INTO v_cogs_account_id FROM chart_of_accounts WHERE account_code = '5101' LIMIT 1;
    
    -- 3. Create the sale record
    INSERT INTO sales (
        invoice_number, sale_type, customer_id, customer_name,
        total_amount, paid_amount, remaining_amount, down_payment,
        status, store_id, created_by, payment_method
    ) VALUES (
        v_invoice_number, p_sale_type, p_customer_id, p_customer_name,
        p_total_amount,
        CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
        CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
        CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
        CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
        p_store_id, p_created_by, p_payment_method
    ) RETURNING id INTO v_sale_id;
    
    -- 4. Create sale items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        INSERT INTO sale_items (
            sale_id, product_id, product_name, quantity, unit_price, total_price
        ) VALUES (
            v_sale_id,
            (v_item->>'product_id')::uuid,
            v_item->>'product_name',
            (v_item->>'qty')::integer,
            (v_item->>'price')::decimal,
            (v_item->>'subtotal')::decimal
        );
        v_total_cogs := v_total_cogs + ((v_item->>'subtotal')::decimal * 0.5);
    END LOOP;
    
    -- 5. Handle cash surplus
    IF p_sale_type = 'cash' AND p_amount_received IS NOT NULL AND p_amount_received > p_total_amount THEN
        v_change_amount := p_amount_received - p_total_amount;
        IF v_change_amount > 0 THEN
            BEGIN
                INSERT INTO cash_surplus (
                    sale_id, customer_id, original_amount, due_amount,
                    surplus_amount, payment_method, status, branch_id
                ) VALUES (
                    v_sale_id, p_customer_id, p_amount_received, p_total_amount,
                    v_change_amount, 'cash', 'active', p_store_id
                ) RETURNING id INTO v_cash_surplus_id;
            EXCEPTION WHEN OTHERS THEN
                -- cash_surplus table may not exist, skip
                NULL;
            END;
        END IF;
    END IF;
    
    -- 6. Create Journal Entry (skip if chart_of_accounts not set up)
    IF p_sale_type = 'cash' THEN
        v_items_array := jsonb_build_array(
            jsonb_build_object(
                'account_id', v_cash_account_id, 'debit_amount', p_total_amount,
                'credit_amount', 0, 'description', 'Cash received from sale',
                'reference_id', v_sale_id, 'reference_type', 'sale', 'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
        
        v_items_array := v_items_array || jsonb_build_array(
            jsonb_build_object(
                'account_id', v_sales_revenue_account_id, 'debit_amount', 0,
                'credit_amount', p_total_amount, 'description', 'Sales revenue - ' || v_invoice_number,
                'reference_id', v_sale_id, 'reference_type', 'sale', 'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
    ELSIF p_sale_type = 'installment' THEN
        v_items_array := jsonb_build_array(
            jsonb_build_object(
                'account_id', v_receivables_account_id, 'debit_amount', p_total_amount,
                'credit_amount', 0, 'description', 'Accounts receivable - ' || v_invoice_number,
                'reference_id', v_sale_id, 'reference_type', 'sale', 'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
        
        v_items_array := v_items_array || jsonb_build_array(
            jsonb_build_object(
                'account_id', v_sales_revenue_account_id, 'debit_amount', 0,
                'credit_amount', p_total_amount, 'description', 'Installment sales revenue - ' || v_invoice_number,
                'reference_id', v_sale_id, 'reference_type', 'sale', 'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
        
        IF p_down_payment > 0 THEN
            v_items_array := v_items_array || jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_cash_account_id, 'debit_amount', p_down_payment,
                    'credit_amount', 0, 'description', 'Down payment received',
                    'reference_id', v_sale_id, 'reference_type', 'sale', 'line_number', v_line_number
                )
            );
            v_line_number := v_line_number + 1;
            
            v_items_array := v_items_array || jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_receivables_account_id, 'debit_amount', 0,
                    'credit_amount', p_down_payment, 'description', 'Down payment applied to receivables',
                    'reference_id', v_sale_id, 'reference_type', 'sale', 'line_number', v_line_number
                )
            );
        END IF;
    END IF;
    
    -- 7. Try to create journal entry (non-fatal if it fails)
    BEGIN
        IF v_cash_account_id IS NOT NULL AND v_sales_revenue_account_id IS NOT NULL THEN
            v_journal_entry_id := create_journal_entry(
                CURRENT_DATE,
                CASE 
                    WHEN p_sale_type = 'cash' THEN 'Cash Sale - ' || v_invoice_number
                    ELSE 'Installment Sale - ' || v_invoice_number
                END,
                v_invoice_number, p_store_id, NULL, v_items_array
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Journal entry creation failed: %', SQLERRM;
    END;
    
    -- 8. Create installment records if installment sale
    -- FIXED: Use installment_amount instead of monthly_payment
    IF p_sale_type = 'installment' THEN
        DECLARE
            v_monthly_amount DECIMAL(12,2);
            v_installment_start_date DATE;
            v_installment_end_date DATE;
        BEGIN
            v_monthly_amount := CASE WHEN p_months > 0 THEN (p_total_amount - p_down_payment) / p_months ELSE (p_total_amount - p_down_payment) END;
            v_installment_start_date := COALESCE(p_due_date, CURRENT_DATE + INTERVAL '1 month');
            v_installment_end_date := v_installment_start_date + (COALESCE(p_months, 1) * INTERVAL '1 month');
            
            INSERT INTO installments (
                sale_id, customer_id, customer_name,
                total_amount, paid_amount, remaining_amount,
                installment_amount, number_of_months, months_paid,
                start_date, end_date, next_due_date, due_day,
                status, store_id, created_by, down_payment
            ) VALUES (
                v_sale_id, p_customer_id, p_customer_name,
                p_total_amount, p_down_payment, p_total_amount - p_down_payment,
                v_monthly_amount, p_months,
                CASE WHEN p_down_payment > 0 THEN 1 ELSE 0 END,
                CURRENT_DATE, v_installment_end_date,
                v_installment_start_date,
                EXTRACT(DAY FROM v_installment_start_date)::INTEGER,
                CASE WHEN (p_total_amount - p_down_payment) <= 0 THEN 'completed' ELSE 'pending' END,
                p_store_id, p_created_by, p_down_payment
            );
        END;
    END IF;
    
    RETURN v_sale_id;
    
EXCEPTION WHEN OTHERS THEN
    RAISE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant permissions
GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO authenticated;
GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO anon;

SELECT 'process_sale_with_accounting function fixed successfully - monthly_payment column issue resolved!' as status;
