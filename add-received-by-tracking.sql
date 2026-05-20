-- Add created_by tracking to stock transactions
-- Update the receive_stock function to accept created_by parameter

CREATE OR REPLACE FUNCTION receive_stock(
    p_product_id UUID,
    p_store_id UUID,
    p_quantity INTEGER,
    p_unit_cost NUMERIC DEFAULT 0,
    p_reference VARCHAR DEFAULT NULL,
    p_supplier VARCHAR DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_created_by UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tx_id UUID;
    v_prev_qty INTEGER;
    v_new_qty INTEGER;
BEGIN
    -- Get current stock
    SELECT COALESCE(stock_quantity, 0) INTO v_prev_qty
    FROM product_stock WHERE product_id = p_product_id AND store_id = p_store_id;

    IF v_prev_qty IS NULL THEN
        v_prev_qty := 0;
        INSERT INTO product_stock (product_id, store_id, stock_quantity)
        VALUES (p_product_id, p_store_id, p_quantity);
        v_new_qty := p_quantity;
    ELSE
        v_new_qty := v_prev_qty + p_quantity;
        UPDATE product_stock SET stock_quantity = v_new_qty, updated_at = NOW()
        WHERE product_id = p_product_id AND store_id = p_store_id;
    END IF;

    -- Also update products table
    UPDATE products SET stock_quantity = COALESCE(stock_quantity, 0) + p_quantity WHERE id = p_product_id;

    -- Record transaction with created_by
    INSERT INTO stock_transactions (
        product_id, store_id, transaction_type, quantity,
        previous_quantity, new_quantity, unit_cost,
        total_cost, reference_number, supplier_name, notes,
        created_by
    ) VALUES (
        p_product_id, p_store_id, 'receive', p_quantity,
        v_prev_qty, v_new_qty, p_unit_cost,
        p_unit_cost * p_quantity, p_reference, p_supplier, p_notes,
        p_created_by
    ) RETURNING id INTO v_tx_id;

    RETURN v_tx_id;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION receive_stock TO authenticated, service_role;

-- Add index for created_by lookup
CREATE INDEX IF NOT EXISTS idx_stock_transactions_created_by ON stock_transactions(created_by);

SELECT 'Stock transaction tracking updated successfully!' as status;
