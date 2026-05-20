-- Function to get next invoice number preview based on store settings
-- Cash sales reset daily (new sequence each day)

CREATE OR REPLACE FUNCTION get_invoice_number_preview(
    p_sale_type TEXT DEFAULT 'installment',
    p_store_id UUID DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $
DECLARE
    v_max_num INTEGER;
    v_next_num INTEGER;
    v_result TEXT;
    v_cash_prefix VARCHAR(10);
    v_laypay_prefix VARCHAR(10);
    v_date_str VARCHAR(8);
BEGIN
-- Get store prefixes if store_id provided
IF p_store_id IS NOT NULL THEN
SELECT COALESCE(cash_prefix, cash_invoice_prefix, 'C'), COALESCE(laypay_prefix, installment_invoice_prefix, 'N')
INTO v_cash_prefix, v_laypay_prefix
FROM stores WHERE id = p_store_id;
ELSE
v_cash_prefix := 'C';
v_laypay_prefix := 'N';
END IF;
    
    -- Get current date in DDMMYYYY format using LOCAL time (not UTC)
    v_date_str := TO_CHAR(NOW() AT TIME ZONE 'Africa/Windhoek', 'DDMMYYYY');
    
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
-- For cash: prefix + DDMMYYYY + 4-digit sequence (RESETS DAILY)
-- Only look at today's date prefix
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
$;

GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO anon;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO service_role;
