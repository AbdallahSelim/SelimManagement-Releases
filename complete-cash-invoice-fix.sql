-- =============================================
-- Complete Fix for Cash Invoice Daily Reset
-- This fixes both get_invoice_number_preview AND process_sale_with_accounting
-- =============================================

-- 1. First, ensure the stores table has the required columns
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_prefix VARCHAR(10) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laypay_prefix VARCHAR(10) DEFAULT 'N';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS last_cash_date DATE;

-- Update existing stores with default values if needed
UPDATE stores 
SET 
    cash_prefix = COALESCE(cash_prefix, 'C'),
    laypay_prefix = COALESCE(laypay_prefix, 'N'),
    cash_daily_counter = COALESCE(cash_daily_counter, 1),
    laybuy_counter = COALESCE(laybuy_counter, 1)
WHERE cash_prefix IS NULL OR laypay_prefix IS NULL;

-- 2. Fix the get_invoice_number_preview function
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
    -- Get store prefixes if store_id provided
    IF p_store_id IS NOT NULL THEN
        SELECT COALESCE(cash_prefix, 'C'), COALESCE(laypay_prefix, 'N')
        INTO v_cash_prefix, v_laypay_prefix
        FROM stores WHERE id = p_store_id;
    ELSE
        v_cash_prefix := 'C';
        v_laypay_prefix := 'N';
    END IF;
    
    -- Use local time (Africa/Windhoek) to get today's date
    v_today_date := (NOW() AT TIME ZONE 'Africa/Windhoek')::DATE;
    v_date_str := TO_CHAR(v_today_date, 'DDMMYYYY');
    
    IF p_sale_type = 'installment' THEN
        -- For installment: prefix + 5-digit sequence (no date, continuous)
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
        -- FOR CASH: Daily reset - only look at TODAY's invoices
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

-- 3. Fix the process_sale_with_accounting function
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
    v_today := (NOW() AT TIME ZONE 'Africa/Windhoek')::DATE;
    v_date_str := TO_CHAR(v_today, 'DDMMYYYY');
    
    -- Get store-specific prefixes and counters
    IF p_store_id IS NOT NULL THEN
        SELECT 
            COALESCE(cash_prefix, 'C'), 
            COALESCE(laypay_prefix, 'N'), 
            COALESCE(cash_daily_counter, 1), 
            COALESCE(laybuy_counter, 1),
            last_cash_date
        INTO v_cash_prefix, v_laypay_prefix, v_daily_counter, v_laybuy_counter, v_last_cash_date
        FROM stores WHERE id = p_store_id;
        
        -- Reset daily counter if new day - use local timezone date comparison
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
        -- Cash sale: {prefix}{DDMMYYYY}{XXXX} format (resets daily)
        v_invoice_number := v_cash_prefix || v_date_str || LPAD(v_daily_counter::text, 4, '0');
        
        -- Increment daily counter and update last date
        UPDATE stores SET 
            cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
            last_cash_date = v_today
        WHERE id = p_store_id;
    ELSE
        -- Installment/Laybuy sale: {prefix}{5-digit sequential} format (no date, continuous)
        v_invoice_number := v_laypay_prefix || LPAD(v_laybuy_counter::text, 5, '0');
        
        -- Increment laybuy counter
        UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1 WHERE id = p_store_id;
    END IF;
    
    -- 2. Create the sale record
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
    
    -- 3. Create sale items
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
    END LOOP;
    
    -- 4. Handle cash surplus if amount received > total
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
    
    RETURN v_sale_id;
    
EXCEPTION WHEN OTHERS THEN
    RAISE;
END;
$$;

GRANT EXECUTE ON FUNCTION process_sale_with_accounting(
    VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB,
    VARCHAR, UUID, DATE, INTEGER
) TO authenticated;

GRANT EXECUTE ON FUNCTION process_sale_with_accounting(
    VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB,
    VARCHAR, UUID, DATE, INTEGER
) TO anon;

-- 4. Test the functions
SELECT 
    'Today (' || TO_CHAR(NOW() AT TIME ZONE 'Africa/Windhoek', 'DD-MM-YYYY') || ')' as current_date,
    get_invoice_number_preview('cash', NULL) as next_cash_invoice,
    get_invoice_number_preview('installment', NULL) as next_installment_invoice;

-- Show stores with their current prefixes and counters
SELECT id, name_en, cash_prefix, laypay_prefix, cash_daily_counter, laybuy_counter, last_cash_date 
FROM stores;

-- Show recent cash invoices
SELECT invoice_number, sale_type, created_at 
FROM sales 
WHERE sale_type = 'cash' 
ORDER BY created_at DESC 
LIMIT 10;
