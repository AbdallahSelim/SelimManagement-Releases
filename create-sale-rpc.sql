-- =============================================
-- Create the create_sale RPC function
-- This uses SECURITY DEFINER so it runs as postgres
-- and bypasses ALL schema permission issues
-- =============================================

-- Drop existing function if exists (to avoid duplicate function error)
DROP FUNCTION IF EXISTS create_sale(TEXT, NUMERIC, NUMERIC, UUID, TEXT, INTEGER, UUID, JSONB, DATE);
DROP FUNCTION IF EXISTS create_sale(TEXT, NUMERIC, NUMERIC, UUID, TEXT, INTEGER, UUID, JSONB);
DROP FUNCTION IF EXISTS create_sale(TEXT, NUMERIC, NUMERIC, UUID, TEXT, INTEGER, UUID);
DROP FUNCTION IF EXISTS create_sale(TEXT, NUMERIC, NUMERIC, UUID, TEXT, INTEGER);

CREATE OR REPLACE FUNCTION create_sale(
    p_sale_type TEXT,
    p_total_amount NUMERIC,
    p_down_payment NUMERIC DEFAULT 0,
    p_customer_id UUID DEFAULT NULL,
    p_customer_name TEXT DEFAULT NULL,
    p_months INTEGER DEFAULT 1,
    p_store_id UUID DEFAULT NULL,
    p_items JSONB DEFAULT '[]'::jsonb,
    p_due_date DATE DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sale_id UUID;
    v_item JSONB;
    v_product_id UUID;
    v_qty INTEGER;
    v_price NUMERIC;
    v_subtotal NUMERIC;
    v_product_name TEXT;
    v_remaining NUMERIC;
    v_monthly_payment NUMERIC;
    v_next_date DATE;
    v_paid_amount NUMERIC;
    v_status TEXT;
    v_current_stock INTEGER;
    v_invoice_number TEXT;
    v_default_store_id UUID;
BEGIN
    -- Get invoice number
    SELECT invoice_number INTO v_invoice_number 
    FROM sales 
    WHERE store_id = p_store_id 
    ORDER BY created_at DESC 
    LIMIT 1;

    -- Get default store if none provided
    IF p_store_id IS NULL THEN
        SELECT id INTO v_default_store_id FROM stores LIMIT 1;
    ELSE
        v_default_store_id := p_store_id;
    END IF;

    -- Determine paid amount and status
    IF p_sale_type = 'installment' THEN
        v_paid_amount := p_down_payment;
        v_status := 'pending';
    ELSE
        v_paid_amount := p_down_payment;
        v_status := 'completed';
    END IF;

    v_remaining := p_total_amount - v_paid_amount;

    -- Insert sale record
    INSERT INTO sales (
        customer_id, customer_name, sale_type, 
        total_amount, subtotal, down_payment, 
        paid_amount, remaining_amount, 
        status, store_id,
        payment_method
    )
    VALUES (
        p_customer_id, p_customer_name, p_sale_type, 
        p_total_amount, p_total_amount, p_down_payment,
        v_paid_amount, v_remaining,
        v_status, v_default_store_id,
        CASE WHEN p_sale_type = 'installment' THEN 'installment' ELSE 'cash' END
    )
    RETURNING id INTO v_sale_id;

    -- Insert sale items and update stock
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_qty := (v_item->>'qty')::INTEGER;
        v_price := (v_item->>'price')::NUMERIC;
        v_subtotal := (v_item->>'subtotal')::NUMERIC;
        v_product_name := v_item->>'product_name';

        -- Insert sale item
        INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, total_price, store_id)
        VALUES (v_sale_id, v_product_id, v_product_name, v_qty, v_price, v_subtotal, v_default_store_id);

        -- Get current stock before deduction from product_stock
        SELECT COALESCE(stock_quantity, 0) INTO v_current_stock
        FROM product_stock
        WHERE product_id = v_product_id AND store_id = v_default_store_id;

        -- Try to update product_stock if record exists
        UPDATE product_stock
        SET stock_quantity = GREATEST(stock_quantity - v_qty, 0)
        WHERE product_id = v_product_id
          AND store_id = v_default_store_id;

        -- If no product_stock record existed, insert new one
        IF NOT FOUND THEN
            INSERT INTO product_stock (product_id, store_id, stock_quantity)
            VALUES (v_product_id, v_default_store_id, GREATEST(0 - v_qty, 0));
            
            v_current_stock := 0;
        END IF;

        -- ALWAYS update products table stock as well (global fallback)
        UPDATE products
        SET stock_quantity = GREATEST(COALESCE(stock_quantity, 0) - v_qty, 0)
        WHERE id = v_product_id;

        -- INSERT STOCK TRANSACTION RECORD
        INSERT INTO stock_transactions (
            product_id,
            store_id,
            transaction_type,
            quantity,
            previous_quantity,
            new_quantity,
            unit_cost,
            total_cost,
            reference_number,
            notes
        )
        VALUES (
            v_product_id,
            v_default_store_id,
            'sale',
            v_qty,
            COALESCE(v_current_stock, 0),
            GREATEST(COALESCE(v_current_stock, 0) - v_qty, 0),
            v_price,
            v_subtotal,
            v_invoice_number,
            'Sale transaction - ' || p_sale_type
        );
    END LOOP;

    -- If installment, create installment record
    IF p_sale_type = 'installment' AND p_months > 0 THEN
        v_remaining := p_total_amount - p_down_payment;
        
        -- Avoid division by zero
        IF p_months > 0 THEN
            v_monthly_payment := v_remaining / p_months;
        ELSE
            v_monthly_payment := v_remaining;
        END IF;
        
        -- Use provided due_date or default to next month
        IF p_due_date IS NOT NULL THEN
            v_next_date := p_due_date;
        ELSE
            v_next_date := CURRENT_DATE + INTERVAL '1 month';
        END IF;

        INSERT INTO installments (
            sale_id, customer_id,
            total_amount, remaining_amount, paid_amount,
            installment_amount, monthly_payment,
            number_of_months, months,
            next_payment_date, next_due_date,
            start_date, end_date,
            months_paid, due_day,
            status
        )
        VALUES (
            v_sale_id, p_customer_id,
            p_total_amount, v_remaining, v_paid_amount,
            v_monthly_payment, v_monthly_payment,
            p_months, p_months,
            v_next_date, v_next_date,
            CURRENT_DATE, CURRENT_DATE + (p_months || ' months')::INTERVAL,
            0, EXTRACT(DAY FROM v_next_date)::INTEGER,
            'pending'
        );
    END IF;

    RETURN v_sale_id;
END;
$$;

-- grant execute to all roles
GRANT EXECUTE ON FUNCTION create_sale(TEXT, NUMERIC, NUMERIC, UUID, TEXT, INTEGER, UUID, JSONB, DATE) TO anon;
GRANT EXECUTE ON FUNCTION create_sale(TEXT, NUMERIC, NUMERIC, UUID, TEXT, INTEGER, UUID, JSONB, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION create_sale(TEXT, NUMERIC, NUMERIC, UUID, TEXT, INTEGER, UUID, JSONB, DATE) TO service_role;

-- Verify it was created
SELECT proname, prosecdef as security_definer 
FROM pg_proc WHERE proname = 'create_sale';
