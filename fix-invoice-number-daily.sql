-- =============================================
-- Fix Invoice Number Generation Issues
-- 1. Use local time instead of UTC
-- 2. Reset sequence daily for cash sales
-- 3. Add returned column
-- =============================================

-- 1. Fix trigger to use local time and reset daily
CREATE OR REPLACE FUNCTION generate_sale_invoice_number_trigger()
RETURNS TRIGGER AS $$
DECLARE
    v_cash_prefix VARCHAR;
    v_laypay_prefix VARCHAR;
    v_date_str VARCHAR;
    v_seq_val INTEGER;
    v_seq_name VARCHAR;
    v_max_existing INTEGER;
BEGIN
    -- Get Store Prefixes
    SELECT cash_prefix, laypay_prefix INTO v_cash_prefix, v_laypay_prefix
    FROM public.stores WHERE id = NEW.store_id;

    -- Default if prefixes are not set
    v_cash_prefix := COALESCE(v_cash_prefix, 'CSH');
    v_laypay_prefix := COALESCE(v_laypay_prefix, 'LAY');

    -- Use local time (Africa/Windhoek timezone)
    v_date_str := TO_CHAR(NOW() AT TIME ZONE 'Africa/Windhoek', 'DDMMYYYY');

    IF NEW.sale_type = 'installment' THEN
        -- Laypay Rule: Store LAYPAY Prefix + XXXXX (continuous, no date)
        -- Build sequence name WITHOUT date for installment
        v_seq_name := 'seq_' || REPLACE(COALESCE(NEW.store_id::text, 'default'), '-', '_') || '_installment';
        
        -- Ensure sequence exists
        EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I', v_seq_name);
        
        -- Get next sequence value
        EXECUTE format('SELECT nextval(%L)', v_seq_name) INTO v_seq_val;
        
        NEW.invoice_number := v_laypay_prefix || LPAD(v_seq_val::TEXT, 5, '0');
    ELSE
        -- Cash Rule: Store cash prefix + DDMMYYYY + XXXX (DAILY RESET)
        -- Build sequence name WITH date for daily reset
        v_seq_name := 'seq_' || REPLACE(COALESCE(NEW.store_id::text, 'default'), '-', '_') || '_cash_' || v_date_str;
        
        -- Drop old sequence if exists (to reset daily)
        EXECUTE format('DROP SEQUENCE IF EXISTS %I', v_seq_name);
        
        -- Create fresh sequence for today
        EXECUTE format('CREATE SEQUENCE %I', v_seq_name);
        
        -- Get next sequence value (always starts at 1)
        EXECUTE format('SELECT nextval(%L)', v_seq_name) INTO v_seq_val;
        
        NEW.invoice_number := v_cash_prefix || v_date_str || LPAD(v_seq_val::TEXT, 4, '0');
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Recreate trigger
DROP TRIGGER IF EXISTS trg_generate_sale_invoice ON public.sales;
CREATE TRIGGER trg_generate_sale_invoice
    BEFORE INSERT ON public.sales
    FOR EACH ROW
    WHEN (NEW.invoice_number IS NULL OR NEW.invoice_number = '')
    EXECUTE FUNCTION generate_sale_invoice_number_trigger();

-- 2. Fix get_invoice_number_preview to use local time and daily reset logic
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
    v_seq_name VARCHAR(100);
BEGIN
    -- Get store prefixes if store_id provided
    IF p_store_id IS NOT NULL THEN
        SELECT COALESCE(cash_prefix, 'CSH'), COALESCE(laypay_prefix, 'LAY')
        INTO v_cash_prefix, v_laypay_prefix
        FROM stores WHERE id = p_store_id;
    ELSE
        v_cash_prefix := 'CSH';
        v_laypay_prefix := 'LAY';
    END IF;
    
    -- Use local time (Africa/Windhoek)
    v_date_str := TO_CHAR(NOW() AT TIME ZONE 'Africa/Windhoek', 'DDMMYYYY');
    
    IF p_sale_type = 'installment' THEN
        -- Installment: continuous sequence (no date)
        v_seq_name := 'seq_' || REPLACE(COALESCE(p_store_id::text, 'default'), '-', '_') || '_installment';
        
        -- Get current max sequence value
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
        -- Cash: daily sequence - check only today's numbers
        v_seq_name := 'seq_' || REPLACE(COALESCE(p_store_id::text, 'default'), '-', '_') || '_cash_' || v_date_str;
        
        -- Only look at today's date prefix for cash sales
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

-- Grant permissions
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO anon;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO service_role;

-- 3. Add returned column to sales table
ALTER TABLE sales ADD COLUMN IF NOT EXISTS returned BOOLEAN DEFAULT FALSE;
GRANT ALL ON sales TO authenticated;
GRANT ALL ON sales TO anon;

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_sales_returned ON sales(returned) WHERE returned = true;

-- 4. Grant all permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon;
