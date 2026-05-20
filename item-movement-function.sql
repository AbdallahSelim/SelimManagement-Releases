-- =============================================
-- Item Movement Card - SQL Function
-- This function retrieves all movement history for an item in a specific store
-- Includes: Sales, Sales Returns, Purchases/Received, Transfers, and Adjustments
-- =============================================

-- Drop existing functions if they exist
DROP FUNCTION IF EXISTS get_item_movement(UUID, UUID, DATE, DATE);
DROP FUNCTION IF EXISTS get_item_movement_summary(UUID, UUID, DATE, DATE);

-- Create the get_item_movement function using SETOF
CREATE OR REPLACE FUNCTION get_item_movement(
    p_product_id UUID,
    p_store_id UUID,
    p_from_date DATE,
    p_to_date DATE
)
RETURNS TABLE (
    id UUID,
    movement_date TIMESTAMP WITH TIME ZONE,
    movement_type VARCHAR(20),
    reference VARCHAR(100),
    quantity INTEGER,
    balance INTEGER,
    notes TEXT,
    created_by UUID,
    unit_price DECIMAL(12,2)
) AS $$
BEGIN
    -- Return all movements combined and ordered by date
    RETURN QUERY
    -- Stock Transactions (Receives)
    SELECT 
        st.id,
        st.created_at AS movement_date,
        'Receive'::VARCHAR(20) AS movement_type,
        COALESCE(st.reference_number, 'REC')::VARCHAR(100) AS reference,
        st.quantity,
        0::INTEGER AS balance,
        st.notes,
        st.created_by,
        st.unit_price
    FROM stock_transactions st
    WHERE st.product_id = p_product_id
      AND st.store_id = p_store_id
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND st.transaction_type = 'receive'
    
    UNION ALL
    
    -- Sales
    SELECT 
        si.id,
        s.created_at AS movement_date,
        'Sale'::VARCHAR(20) AS movement_type,
        s.invoice_number::VARCHAR(100) AS reference,
        -si.quantity AS quantity,
        0::INTEGER AS balance,
        s.notes,
        s.created_by,
        si.unit_price
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.product_id = p_product_id
      AND si.store_id = p_store_id
      AND s.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND s.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND s.status != 'cancelled'
    
    UNION ALL
    
    -- Sales Returns
    SELECT 
        sr.id,
        sr.created_at AS movement_date,
        'Sale Return'::VARCHAR(20) AS movement_type,
        COALESCE(s.invoice_number, 'RET')::VARCHAR(100) AS reference,
        COALESCE(
            (SELECT SUM((item->>'quantity')::INTEGER) 
            FROM jsonb_array_elements(sr.items) item 
            WHERE item->>'product_id' = p_product_id::TEXT),
            0
        ) AS quantity,
        0::INTEGER AS balance,
        sr.reason AS notes,
        sr.returned_by AS created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM sales_returns sr
    LEFT JOIN sales s ON s.id = sr.sale_id
    WHERE sr.store_id = p_store_id
      AND sr.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sr.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    UNION ALL
    
    -- Transfer In
    SELECT 
        sti.id,
        st.created_at AS movement_date,
        'Transfer In'::VARCHAR(20) AS movement_type,
        st.transfer_number::VARCHAR(100) AS reference,
        sti.quantity,
        0::INTEGER AS balance,
        st.notes,
        st.created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.to_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    UNION ALL
    
    -- Transfer Out
    SELECT 
        sti.id,
        st.created_at AS movement_date,
        'Transfer Out'::VARCHAR(20) AS movement_type,
        st.transfer_number::VARCHAR(100) AS reference,
        -sti.quantity AS quantity,
        0::INTEGER AS balance,
        st.notes,
        st.created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.from_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    UNION ALL
    
    -- Adjustments
    SELECT 
        sa.id,
        sa.created_at AS movement_date,
        'Adjustment'::VARCHAR(20) AS movement_type,
        COALESCE(sa.adjustment_number, 'ADJ')::VARCHAR(100) AS reference,
        CASE WHEN sa.adjustment_type = 'increase' THEN sa.adjustment_quantity
             WHEN sa.adjustment_type = 'decrease' THEN -sa.adjustment_quantity
             ELSE sa.adjustment_quantity END AS quantity,
        0::INTEGER AS balance,
        sa.reason AS notes,
        sa.created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM stock_adjustments sa
    WHERE sa.product_id = p_product_id
      AND sa.store_id = p_store_id
      AND sa.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sa.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    ORDER BY movement_date ASC;
END;
$$ LANGUAGE plpgsql;

-- Create function to get movement summary
CREATE OR REPLACE FUNCTION get_item_movement_summary(
    p_product_id UUID,
    p_store_id UUID,
    p_from_date DATE,
    p_to_date DATE
)
RETURNS TABLE (
    opening_balance INTEGER,
    total_in INTEGER,
    total_out INTEGER,
    closing_balance INTEGER
) AS $$
DECLARE
    v_opening_balance INTEGER := 0;
    v_total_in INTEGER := 0;
    v_total_out INTEGER := 0;
    v_closing_balance INTEGER := 0;
    v_current_stock INTEGER := 0;
BEGIN
    -- Get current stock
    SELECT COALESCE(ps.stock_quantity, 0) INTO v_current_stock
    FROM product_stock ps
    WHERE ps.product_id = p_product_id AND ps.store_id = p_store_id;

    -- Get opening balance - last transaction before from_date
    SELECT COALESCE(st.new_quantity, 0) INTO v_opening_balance
    FROM stock_transactions st
    WHERE st.product_id = p_product_id 
      AND st.store_id = p_store_id
      AND st.created_at < p_from_date::TIMESTAMP WITH TIME ZONE
    ORDER BY st.created_at DESC
    LIMIT 1;

    IF v_opening_balance IS NULL OR v_opening_balance = 0 THEN
        -- Try to calculate from current stock minus movements
        v_opening_balance := v_current_stock;
    END IF;

    -- Calculate total receives (in)
    SELECT COALESCE(SUM(st.quantity), 0) INTO v_total_in
    FROM stock_transactions st
    WHERE st.product_id = p_product_id
      AND st.store_id = p_store_id
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND st.transaction_type = 'receive';

    -- Calculate total sales (out)
    SELECT COALESCE(SUM(si.quantity), 0) INTO v_total_out
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.product_id = p_product_id
      AND si.store_id = p_store_id
      AND s.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND s.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND s.status != 'cancelled';

    -- Add returns (in)
    SELECT COALESCE(SUM(
        COALESCE(
            (SELECT SUM((item->>'quantity')::INTEGER) 
            FROM jsonb_array_elements(sr.items) item 
            WHERE item->>'product_id' = p_product_id::TEXT),
            0
        )
    ), 0) INTO v_total_in
    FROM sales_returns sr
    WHERE sr.store_id = p_store_id
      AND sr.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sr.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Add transfer ins (in)
    SELECT COALESCE(SUM(sti.quantity), 0) INTO v_total_in
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.to_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Add transfer outs (out)
    SELECT COALESCE(SUM(sti.quantity), 0) INTO v_total_out
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.from_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Add adjustments (can be in or out)
    SELECT COALESCE(SUM(
        CASE WHEN sa.adjustment_type = 'increase' THEN sa.adjustment_quantity
             WHEN sa.adjustment_type = 'decrease' THEN -sa.adjustment_quantity
             ELSE 0 END
    ), 0) INTO v_total_in
    FROM stock_adjustments sa
    WHERE sa.product_id = p_product_id
      AND sa.store_id = p_store_id
      AND sa.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sa.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Calculate closing balance
    v_closing_balance := v_opening_balance + v_total_in - v_total_out;

    RETURN QUERY SELECT v_opening_balance, v_total_in, v_total_out, v_closing_balance;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION get_item_movement(UUID, UUID, DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION get_item_movement_summary(UUID, UUID, DATE, DATE) TO authenticated;

SELECT 'Item Movement functions created successfully!' AS status;
