-- =============================================
-- Fix Cash Invoice Daily Reset - Final Version
-- Ensures cash invoice numbers reset to 001 each new day
-- Uses proper local timezone (Africa/Windhoek)
-- =============================================

-- Drop existing function
DROP FUNCTION IF EXISTS get_invoice_number_preview(TEXT, UUID);

-- Create improved function with proper daily reset logic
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
        -- Get max number from ALL installment invoices (regardless of date)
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
        -- Get today's date string
        
        -- First, find the highest invoice number for TODAY only
        -- This ensures we only count invoices created on the current day
        SELECT COALESCE(MAX(invoice_number), NULL) INTO v_max_invoice
        FROM sales 
        WHERE sale_type = 'cash'
          AND invoice_number LIKE v_cash_prefix || v_date_str || '%';
        
        -- If we found an invoice for today, extract the sequence number
        IF v_max_invoice IS NOT NULL THEN
            -- Extract the last 4 digits (sequence)
            v_max_num := SUBSTRING(v_max_invoice FROM LENGTH(v_max_invoice)-3 FOR 4)::INTEGER;
        ELSE
            -- No invoices today - start from 0 so next is 1
            v_max_num := 0;
        END IF;
        
        v_next_num := v_max_num + 1;
        v_result := v_cash_prefix || v_date_str || LPAD(v_next_num::TEXT, 4, '0');
    END IF;
    
    RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO anon;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO service_role;

-- Test the function
SELECT 
    'Today (' || TO_CHAR(NOW() AT TIME ZONE 'Africa/Windhoek', 'DD-MM-YYYY') || ')' as current_date,
    get_invoice_number_preview('cash', NULL) as next_cash_invoice,
    get_invoice_number_preview('installment', NULL) as next_installment_invoice;

-- Show recent cash invoices to verify
SELECT invoice_number, sale_type, created_at 
FROM sales 
WHERE sale_type = 'cash' 
ORDER BY created_at DESC 
LIMIT 10;
