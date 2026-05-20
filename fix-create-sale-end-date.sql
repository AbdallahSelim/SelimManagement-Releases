-- Fix: Add end_date to create_sale function for installments
-- Run this to fix the null end_date issue

-- Use CASCADE to drop all dependent functions
DROP FUNCTION IF EXISTS create_sale CASCADE;

-- Now create the function fresh
CREATE OR REPLACE FUNCTION create_sale(
    p_sale_type TEXT,
    p_total_amount NUMERIC,
    p_down_payment NUMERIC DEFAULT 0,
    p_customer_id UUID DEFAULT NULL,
    p_customer_name TEXT DEFAULT NULL,
    p_months INTEGER DEFAULT 1,
    p_store_id UUID DEFAULT NULL,
    p_items JSONB DEFAULT '[]'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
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
BEGIN
    -- Insert sale record
    INSERT INTO sales (customer_id, customer_name, sale_type, total_amount, down_payment, store_id, paid_amount, remaining_amount)
    VALUES (p_customer_id, p_customer_name, p_sale_type, p_total_amount, p_down_payment, p_store_id, p_down_payment, p_total_amount - p_down_payment)
    RETURNING id INTO v_sale_id;

    -- Insert sales items and update stock
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_qty := (v_item->>'qty')::INTEGER;
        v_price := (v_item->>'price')::NUMERIC;
        v_subtotal := (v_item->>'subtotal')::NUMERIC;
        v_product_name := v_item->>'product_name';

        -- Insert sales item
        INSERT INTO sales_items (sale_id, product_id, product_name, quantity, unit_price, total_price, store_id)
        VALUES (v_sale_id, v_product_id, v_product_name, v_qty, v_price, v_subtotal, p_store_id);

        -- Deduct stock from product_stores if store_id provided
        IF p_store_id IS NOT NULL THEN
            UPDATE product_stock
            SET stock_quantity = stock_quantity - v_qty
            WHERE product_id = v_product_id
              AND store_id = p_store_id
              AND stock_quantity >= v_qty;
        ELSE
            -- Fallback to products table
            UPDATE products 
            SET stock_quantity = stock_quantity - v_qty
            WHERE id = v_product_id;
        END IF;
    END LOOP;

    -- If installment, create installment record WITH end_date
    IF p_sale_type = 'installment' AND p_months > 0 THEN
        v_remaining := p_total_amount - p_down_payment;
        v_monthly_payment := v_remaining / p_months;
        v_next_date := CURRENT_DATE + INTERVAL '1 month';

        INSERT INTO installments (sale_id, customer_id, customer_name, months, monthly_payment, total_amount, remaining_amount, next_payment_date, end_date)
        VALUES (v_sale_id, p_customer_id, p_customer_name, p_months, v_monthly_payment, p_total_amount, v_remaining, v_next_date, v_next_date + ((p_months - 1) * INTERVAL '1 month'));
    END IF;

    RETURN v_sale_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_sale TO authenticated;
GRANT EXECUTE ON FUNCTION create_sale TO anon;

SELECT 'create_sale function updated with end_date support!' as status;
