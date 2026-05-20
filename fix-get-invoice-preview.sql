-- Function to get next invoice number preview based on store settings
-- Uses store-specific prefixes from the stores table
-- Cash sales reset daily (new sequence each day)
-- Installment sales use continuous sequential numbering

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
    v_today DATE;
    v_last_cash_date DATE;
    v_daily_counter INTEGER;
    v_laybuy_counter INTEGER;
BEGIN
    v_today := CURRENT_DATE;
    v_date_str := TO_CHAR(v_today, 'DDMMYYYY');
    
    -- Get store prefixes if store_id provided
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
        v_cash_prefix := 'C';
        v_laypay_prefix := 'N';
        v_daily_counter := 1;
        v_laybuy_counter := 1;
    END IF;
    
    IF p_sale_type = 'installment' THEN
        -- For installment: prefix + 5-digit sequence (no date, continuous)
        -- Example: NL00001 for Main Store with laypay_prefix='NL'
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
        -- For cash: prefix + DDMMYYYY + 4-digit sequence (RESETS DAILY)
        -- Example: MC040420260001 for Main Store with cash_prefix='MC'
        SELECT COALESCE(MAX(
            CASE 
                WHEN invoice_number ~ ('^' || v_cash_prefix || v_date_str || '[0-9]{4}$')
                THEN SUBSTRING(invoice_number FROM LENGTH(v_cash_prefix || v_date_str)+1 FOR 4)::INTEGER
                ELSE 0
            END
        ), 0) INTO v_max_num FROM sales
        WHERE invoice_number LIKE v_cash_prefix || v_date_str || '%';
        
        v_next_num := v_max_num + 1;
        v_result := v_cash_prefix || v_date_str || LPAD(v_next_num::TEXT, 4, '0');
    END IF;
    
    RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO anon;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO service_role;

SELECT 'get_invoice_number_preview function updated to use store-specific prefixes!' as status;