-- =============================================
-- Part 2: Functions for Order Request Numbers
-- Run this second
-- =============================================

-- get_next_order_request_number
DROP FUNCTION IF EXISTS get_next_order_request_number();

CREATE OR REPLACE FUNCTION get_next_order_request_number()
RETURNS TEXT AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM order_requests
    WHERE request_number LIKE 'OR-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'OR-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_order_request_number() TO authenticated;
GRANT EXECUTE ON FUNCTION get_next_order_request_number() TO anon;
GRANT EXECUTE ON FUNCTION get_next_order_request_number() TO service_role;

-- get_next_purchase_invoice_number
DROP FUNCTION IF EXISTS get_next_purchase_invoice_number();

CREATE OR REPLACE FUNCTION get_next_purchase_invoice_number()
RETURNS TEXT AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM purchases
    WHERE invoice_number LIKE 'PUR-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'PUR-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_purchase_invoice_number() TO authenticated;
GRANT EXECUTE ON FUNCTION get_next_purchase_invoice_number() TO anon;
GRANT EXECUTE ON FUNCTION get_next_purchase_invoice_number() TO service_role;

-- get_next_sale_invoice_number
DROP FUNCTION IF EXISTS get_next_sale_invoice_number();

CREATE OR REPLACE FUNCTION get_next_sale_invoice_number()
RETURNS TEXT AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM sales
    WHERE invoice_number LIKE 'INV-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'INV-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_sale_invoice_number() TO authenticated;
GRANT EXECUTE ON FUNCTION get_next_sale_invoice_number() TO anon;
GRANT EXECUTE ON FUNCTION get_next_sale_invoice_number() TO service_role;

SELECT 'Part 2 complete: Number generation functions created' as status;