-- =============================================
-- Fix process_sale_with_accounting function to use store-specific prefixes
-- This ensures the invoice number saved matches what is displayed during preview
-- =============================================

-- Drop existing function first
DROP FUNCTION IF EXISTS process_sale_with_accounting(
    VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB,
    VARCHAR, UUID, DATE, INTEGER
);

CREATE FUNCTION process_sale_with_accounting(
    p_sale_type VARCHAR(20),  -- 'cash' or 'installment'
    p_total_amount DECIMAL(12,2),
    p_down_payment DECIMAL(12,2),
    p_amount_received DECIMAL(12,2),  -- For cash sales: amount customer paid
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
    v_journal_entry_id UUID;
    v_cash_surplus_id UUID;
    v_change_amount DECIMAL(12,2);
    
    -- Account IDs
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
    
    -- Store prefix variables
    v_cash_prefix VARCHAR(10);
    v_laypay_prefix VARCHAR(10);
    v_daily_counter INTEGER;
    v_laybuy_counter INTEGER;
    v_date_str VARCHAR(8);
    v_today DATE;
    v_last_cash_date DATE;
    
BEGIN
    -- 1. Generate invoice number based on store and sale type
    -- Use store-specific prefixes from the stores table
    v_today := CURRENT_DATE;
    v_date_str := TO_CHAR(v_today, 'DDMMYYYY');
    
    -- Get store-specific prefixes and counters
    -- Note: Main Store might have cash_prefix='MC' and laypay_prefix='NL'
    IF p_store_id IS NOT NULL THEN
        SELECT 
            COALESCE(cash_prefix, 'C'), 
            COALESCE(laypay_prefix, 'N'), 
            COALESCE(cash_daily_counter, 1), 
            COALESCE(laybuy_counter, 1),
            last_cash_date
        INTO v_cash_prefix, v_laypay_prefix, v_daily_counter, v_laybuy_counter, v_last_cash_date
        FROM stores WHERE id = p_store_id;
        
        -- Reset daily counter if new day
        IF v_last_cash_date IS NULL OR v_last_cash_date <> v_today THEN
            v_daily_counter := 1;
        END IF;
    ELSE
        -- Fallback if no store_id
        v_cash_prefix := 'C';
        v_laypay_prefix := 'N';
        v_daily_counter := 1;
        v_laybuy_counter := 1;
    END IF;
    
    IF p_sale_type = 'cash' THEN
        -- Cash sale: {prefix}{DDMMYYYY}{XXXX} format (resets daily, no hyphen)
        -- Example: MC040420260001 for Main Store with prefix 'MC'
        v_invoice_number := v_cash_prefix || v_date_str || LPAD(v_daily_counter::text, 4, '0');
        
        -- Increment daily counter and update last date
        UPDATE stores SET 
            cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
            last_cash_date = v_today
        WHERE id = p_store_id;
    ELSE
        -- Installment/Laybuy sale: {prefix}{5-digit sequential} format (no date, continuous)
        -- Example: NL00001 for Main Store with laypay_prefix 'NL'
        v_invoice_number := v_laypay_prefix || LPAD(v_laybuy_counter::text, 5, '0');
        
        -- Increment laybuy counter
        UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1 WHERE id = p_store_id;
    END IF;
    
    -- 2. Get GL account IDs (using default system accounts)
    SELECT id INTO v_cash_account_id FROM chart_of_accounts WHERE account_code = '1102' LIMIT 1;
    SELECT id INTO v_sales_revenue_account_id FROM chart_of_accounts WHERE account_code = '4101' LIMIT 1;
    SELECT id INTO v_receivables_account_id FROM chart_of_accounts WHERE account_code = '1101' LIMIT 1;
    SELECT id INTO v_surplus_account_id FROM chart_of_accounts WHERE account_code = '4450' LIMIT 1;
    SELECT id INTO v_inventory_account_id FROM chart_of_accounts WHERE account_code = '1201' LIMIT 1;
    SELECT id INTO v_cogs_account_id FROM chart_of_accounts WHERE account_code = '5101' LIMIT 1;
    
    -- 3. Create the sale record
    INSERT INTO sales (
        invoice_number,
        sale_type,
        customer_id,
        customer_name,
        total_amount,
        paid_amount,
        remaining_amount,
        down_payment,
        status,
        store_id,
        created_by
    ) VALUES (
        v_invoice_number,
        p_sale_type,
        p_customer_id,
        p_customer_name,
        p_total_amount,
        CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
        CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
        CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
        CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
        p_store_id,
        p_created_by
    ) RETURNING id INTO v_sale_id;
    
    -- 4. Create sale items and calculate COGS
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        INSERT INTO sale_items (
            sale_id,
            product_id,
            product_name,
            quantity,
            unit_price,
            total_price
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
    
    -- 5. Handle cash surplus if amount received > total
    IF p_sale_type = 'cash' AND p_amount_received IS NOT NULL AND p_amount_received > p_total_amount THEN
        v_change_amount := p_amount_received - p_total_amount;
        
        IF v_change_amount > 0 THEN
            INSERT INTO cash_surplus (
                sale_id,
                customer_id,
                original_amount,
                due_amount,
                surplus_amount,
                payment_method,
                status,
                branch_id
            ) VALUES (
                v_sale_id,
                p_customer_id,
                p_amount_received,
                p_total_amount,
                v_change_amount,
                'cash',
                'active',
                p_store_id
            ) RETURNING id INTO v_cash_surplus_id;
        END IF;
    END IF;
    
    -- 6. Create Journal Entry for the sale
    IF p_sale_type = 'cash' THEN
        v_items_array := jsonb_build_array(
            jsonb_build_object(
                'account_id', v_cash_account_id,
                'debit_amount', p_total_amount,
                'credit_amount', 0,
                'description', 'Cash received from sale',
                'reference_id', v_sale_id,
                'reference_type', 'sale',
                'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
        
        v_items_array := v_items_array || jsonb_build_array(
            jsonb_build_object(
                'account_id', v_sales_revenue_account_id,
                'debit_amount', 0,
                'credit_amount', p_total_amount,
                'description', 'Sales revenue - ' || v_invoice_number,
                'reference_id', v_sale_id,
                'reference_type', 'sale',
                'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
        
        IF v_change_amount > 0 THEN
            v_items_array := v_items_array || jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_surplus_account_id,
                    'debit_amount', v_change_amount,
                    'credit_amount', 0,
                    'description', 'Change to customer held',
                    'reference_id', v_cash_surplus_id,
                    'reference_type', 'cash_surplus',
                    'line_number', v_line_number
                )
            );
            v_line_number := v_line_number + 1;
        END IF;
        
        IF v_total_cogs > 0 AND v_cogs_account_id IS NOT NULL AND v_inventory_account_id IS NOT NULL THEN
            v_items_array := v_items_array || jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_cogs_account_id,
                    'debit_amount', v_total_cogs,
                    'credit_amount', 0,
                    'description', 'Cost of goods sold',
                    'reference_id', v_sale_id,
                    'reference_type', 'sale',
                    'line_number', v_line_number
                )
            );
            v_line_number := v_line_number + 1;
            
            v_items_array := v_items_array || jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_inventory_account_id,
                    'debit_amount', 0,
                    'credit_amount', v_total_cogs,
                    'description', 'Inventory reduction',
                    'reference_id', v_sale_id,
                    'reference_type', 'sale',
                    'line_number', v_line_number
                )
            );
        END IF;
        
    ELSIF p_sale_type = 'installment' THEN
        v_items_array := jsonb_build_array(
            jsonb_build_object(
                'account_id', v_receivables_account_id,
                'debit_amount', p_total_amount,
                'credit_amount', 0,
                'description', 'Accounts receivable - ' || v_invoice_number,
                'reference_id', v_sale_id,
                'reference_type', 'sale',
                'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
        
        v_items_array := v_items_array || jsonb_build_array(
            jsonb_build_object(
                'account_id', v_sales_revenue_account_id,
                'debit_amount', 0,
                'credit_amount', p_total_amount,
                'description', 'Installment sales revenue - ' || v_invoice_number,
                'reference_id', v_sale_id,
                'reference_type', 'sale',
                'line_number', v_line_number
            )
        );
        v_line_number := v_line_number + 1;
        
        IF p_down_payment > 0 THEN
            v_items_array := v_items_array || jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_cash_account_id,
                    'debit_amount', p_down_payment,
                    'credit_amount', 0,
                    'description', 'Down payment received',
                    'reference_id', v_sale_id,
                    'reference_type', 'sale',
                    'line_number', v_line_number
                )
            );
            v_line_number := v_line_number + 1;
            
            v_items_array := v_items_array || jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_receivables_account_id,
                    'debit_amount', 0,
                    'credit_amount', p_down_payment,
                    'description', 'Down payment applied to receivables',
                    'reference_id', v_sale_id,
                    'reference_type', 'sale',
                    'line_number', v_line_number
                )
            );
        END IF;
    END IF;
    
    -- 7. Create the journal entry
    BEGIN
        IF v_cash_account_id IS NOT NULL AND v_sales_revenue_account_id IS NOT NULL THEN
            v_journal_entry_id := create_journal_entry(
                CURRENT_DATE,
                CASE 
                    WHEN p_sale_type = 'cash' THEN 'Cash Sale - ' || v_invoice_number
                    ELSE 'Installment Sale - ' || v_invoice_number
                END,
                v_invoice_number,
                p_store_id,
                NULL,
                v_items_array
            );
        ELSE
            RAISE NOTICE 'Chart of accounts not set up, skipping journal entry';
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Journal entry creation failed: %', SQLERRM;
    END;
    
    -- 8. Create installment records if installment sale
    IF p_sale_type = 'installment' AND p_months > 1 THEN
        DECLARE
            v_monthly_amount DECIMAL(12,2);
            v_installment_start_date DATE;
            v_installment_end_date DATE;
        BEGIN
            v_monthly_amount := (p_total_amount - p_down_payment) / p_months;
            v_installment_start_date := COALESCE(p_due_date, CURRENT_DATE + INTERVAL '1 month');
            v_installment_end_date := v_installment_start_date + ((p_months - 1) * INTERVAL '1 month');
            
            FOR i IN 1..p_months LOOP
                INSERT INTO installments (
                    sale_id,
                    customer_id,
                    total_amount,
                    paid_amount,
                    remaining_amount,
                    installment_amount,
                    number_of_months,
                    months_paid,
                    start_date,
                    end_date,
                    next_due_date,
                    status
                ) VALUES (
                    v_sale_id,
                    p_customer_id,
                    p_total_amount,
                    CASE WHEN i = 1 THEN p_down_payment ELSE 0 END,
                    CASE WHEN i = 1 THEN p_total_amount - p_down_payment ELSE p_total_amount END,
                    v_monthly_amount,
                    p_months,
                    CASE WHEN i = 1 THEN 0 ELSE NULL END,
                    v_installment_start_date,
                    v_installment_end_date,
                    v_installment_start_date + ((i-1) * INTERVAL '1 month'),
                    'pending'
                );
            END LOOP;
        END;
    END IF;
    
    RETURN v_sale_id;
    
EXCEPTION WHEN OTHERS THEN
    RAISE;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION process_sale_with_accounting(
    VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB,
    VARCHAR, UUID, DATE, INTEGER
) TO authenticated;

GRANT EXECUTE ON FUNCTION process_sale_with_accounting(
    VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB,
    VARCHAR, UUID, DATE, INTEGER
) TO anon;

SELECT 'process_sale_with_accounting function fixed to use store-specific prefixes!' as status;