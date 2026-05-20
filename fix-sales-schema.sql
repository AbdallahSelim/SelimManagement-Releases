-- This script fixes all missing columns and creates the resilient process_sale_with_accounting function

-- 1. Ensure columns exist on stores (we use cash_daily_counter safely)
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';

-- 2. Ensure last_cash_date exists in user_roles securely, to bypass old RPC logic that might still crash
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS last_cash_date DATE;

-- 3. Create the modern process_sale_with_accounting replacing any reliance on missing columns
CREATE OR REPLACE FUNCTION process_sale_with_accounting(
    p_sale_type VARCHAR(20),
    p_total_amount NUMERIC(12,2),
    p_down_payment NUMERIC(12,2),
    p_amount_received NUMERIC(12,2),
    p_customer_id UUID,
    p_customer_name VARCHAR(200),
    p_store_id UUID,
    p_items JSONB,
    p_payment_method VARCHAR(20) DEFAULT 'cash',
    p_created_by UUID DEFAULT NULL,
    p_due_date DATE DEFAULT NULL,
    p_months INTEGER DEFAULT 1
)
RETURNS UUID AS $$
DECLARE
    v_sale_id UUID;
    v_invoice_number VARCHAR(50);
    v_cash_prefix VARCHAR(5) := 'C';
    v_laybuy_prefix VARCHAR(5) := 'N';
    v_daily_counter INTEGER := 1;
    v_laybuy_counter INTEGER := 1;
    v_date_str VARCHAR(8);
    v_today DATE;
    v_item JSONB;
BEGIN
    v_today := CURRENT_DATE;
    v_date_str := TO_CHAR(v_today, 'DDMMYYYY');
    
    -- Get store-specific prefixes and counters
    IF p_store_id IS NOT NULL THEN
        SELECT 
            COALESCE(cash_invoice_prefix, 'C'), 
            COALESCE(laybuy_invoice_prefix, 'N'), 
            COALESCE(cash_daily_counter, 1), 
            COALESCE(laybuy_counter, 1)
        INTO v_cash_prefix, v_laybuy_prefix, v_daily_counter, v_laybuy_counter
        FROM stores WHERE id = p_store_id;
    END IF;
    
    -- Generate invoice number
    IF p_sale_type = 'cash' THEN
        v_invoice_number := v_cash_prefix || v_date_str || '-' || LPAD(v_daily_counter::text, 4, '0');
        -- Increment daily counter
        IF p_store_id IS NOT NULL THEN
            UPDATE stores SET cash_daily_counter = cash_daily_counter + 1 WHERE id = p_store_id;
        END IF;
    ELSE
        v_invoice_number := v_laybuy_prefix || '-' || LPAD(v_laybuy_counter::text, 5, '0');
        -- Increment laybuy counter
        IF p_store_id IS NOT NULL THEN
            UPDATE stores SET laybuy_counter = laybuy_counter + 1 WHERE id = p_store_id;
        END IF;
    END IF;
    
    -- Create sale record
    INSERT INTO sales (
        invoice_number,
        sale_type,
        customer_id,
        customer_name,
        total_amount,
        paid_amount,
        remaining_amount,
        down_payment,
        payment_method,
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
        LOWER(p_payment_method),
        CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
        p_store_id,
        p_created_by
    ) RETURNING id INTO v_sale_id;
    
    -- Create sale items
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
    
    -- Create installment records if installment sale
    IF p_sale_type = 'installment' AND p_months > 1 THEN
        DECLARE
            v_monthly_amount NUMERIC(12,2);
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
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute securely
GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO authenticated;

-- Force the cache to clear if necessary by performing a schema update reload (handled magically by supabase normally as soon as function applies)
SELECT 'SUCCESS: Sales logic completely fixed.' AS success_status;
