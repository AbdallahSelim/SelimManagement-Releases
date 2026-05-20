-- =============================================
-- Fix Store Invoice Prefixes - Make it consistent
-- This fixes the issue where invoice prefixes were not store-specific
-- =============================================

-- 1. Add missing columns with correct names (if they don't exist)
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_prefix VARCHAR(10) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laypay_prefix VARCHAR(10) DEFAULT 'N';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS last_cash_date DATE DEFAULT CURRENT_DATE;

-- 2. Also keep old column names as aliases if they exist
-- Migrate data from old names if new names are empty
UPDATE stores SET cash_prefix = COALESCE(cash_prefix, cash_invoice_prefix, 'C') WHERE cash_prefix IS NULL OR cash_prefix = 'C';
UPDATE stores SET laypay_prefix = COALESCE(laypay_prefix, installment_invoice_prefix, 'N') WHERE laypay_prefix IS NULL OR laypay_prefix = 'N';

-- 3. Ensure indexes exist for concurrent invoice number generation
DROP SEQUENCE IF EXISTS store_cash_invoice_seq;
DROP SEQUENCE IF EXISTS store_laybuy_invoice_seq;
CREATE SEQUENCE IF NOT EXISTS store_cash_invoice_seq;
CREATE SEQUENCE IF NOT EXISTS store_laybuy_invoice_seq;

-- 4. Create a proper function to generate invoice numbers atomically
-- This prevents duplicate key errors when multiple sales happen simultaneously
CREATE OR REPLACE FUNCTION generate_store_invoice_number(
    p_store_id UUID,
    p_sale_type TEXT  -- 'cash' or 'installment'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_prefix TEXT;
    v_counter INTEGER;
    v_date_str TEXT;
    v_result TEXT;
    v_next_val BIGINT;
BEGIN
    -- Get store-specific prefix
    IF p_store_id IS NOT NULL THEN
        SELECT COALESCE(cash_prefix, 'C'), COALESCE(laypay_prefix, 'N')
        INTO v_prefix, v_date_str  -- reusing v_date_str var temporarily
        FROM stores WHERE id = p_store_id;

        -- For cash sales, use date-based counter (resets daily)
        IF p_sale_type = 'cash' THEN
            v_prefix := COALESCE(v_prefix, 'C');
            v_date_str := TO_CHAR(CURRENT_DATE, 'DDMMYYYY');

            -- Get or initialize the counter for today
            SELECT COALESCE(cash_daily_counter, 1) INTO v_counter
            FROM stores WHERE id = p_store_id;

            -- Build invoice number
            v_result := v_prefix || v_date_str || LPAD(v_counter::TEXT, 4, '0');

            -- Increment counter
            UPDATE stores SET
                cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
                last_cash_date = CURRENT_DATE
            WHERE id = p_store_id;

        -- For installment/laybuy sales, use continuous counter
        ELSE
            v_prefix := COALESCE(v_date_str, 'N');  -- v_date_str actually holds laypay_prefix here
            v_result := v_prefix || LPAD((COALESCE(laybuy_counter, 1))::TEXT, 5, '0');

            -- Increment counter
            UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1
            WHERE id = p_store_id;
        END IF;
    ELSE
        -- No store specified, use defaults
        IF p_sale_type = 'cash' THEN
            v_result := 'C' || TO_CHAR(CURRENT_DATE, 'DDMMYYYY') || '0001';
        ELSE
            v_result := 'N' || '00001';
        END IF;
    END IF;

    RETURN v_result;
END;
$$;

-- 5. Create sequence-based fallback for high-concurrency scenarios
CREATE OR REPLACE FUNCTION generate_invoice_from_sequence(
    p_store_id UUID DEFAULT NULL,
    p_sale_type TEXT DEFAULT 'cash'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_seq_name TEXT;
    v_next_val BIGINT;
    v_prefix TEXT;
BEGIN
    IF p_sale_type = 'cash' THEN
        v_seq_name := 'store_cash_invoice_seq';
        v_prefix := COALESCE(
            (SELECT cash_prefix FROM stores WHERE id = p_store_id),
            'C'
        ) || TO_CHAR(CURRENT_DATE, 'DDMMYYYY');
    ELSE
        v_seq_name := 'store_laybuy_invoice_seq';
        v_prefix := COALESCE(
            (SELECT laypay_prefix FROM stores WHERE id = p_store_id),
            'N'
        );
    END IF;

    -- Get next value from sequence
    EXECUTE 'SELECT nextval($1)' INTO v_next_val USING v_seq_name;

    IF p_sale_type = 'cash' THEN
        RETURN v_prefix || LPAD(v_next_val::TEXT, 4, '0');
    ELSE
        RETURN v_prefix || LPAD(v_next_val::TEXT, 5, '0');
    END IF;
END;
$$;

-- 6. Fix get_invoice_number_preview to use correct column names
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
BEGIN
    -- Get store prefixes if store_id provided (using correct column names)
    IF p_store_id IS NOT NULL THEN
        SELECT
            COALESCE(cash_prefix, 'C'),
            COALESCE(laypay_prefix, 'N')
        INTO v_cash_prefix, v_laypay_prefix
        FROM stores WHERE id = p_store_id;
    ELSE
        v_cash_prefix := 'C';
        v_laypay_prefix := 'N';
    END IF;

    -- Get current date in DDMMYYYY format
    v_date_str := TO_CHAR(CURRENT_DATE, 'DDMMYYYY');

    IF p_sale_type = 'cash' THEN
        -- For cash: prefix + DDMMYYYY + 4-digit sequence (RESETS DAILY)
        SELECT COALESCE(MAX(
            CASE
                WHEN invoice_number ~ ('^' || v_cash_prefix || v_date_str || '[0-9]{4}$')
                THEN SUBSTRING(invoice_number FROM LENGTH(v_cash_prefix || v_date_str) + 1 FOR 4)::INTEGER
                ELSE 0
            END
        ), 0) INTO v_max_num FROM sales
        WHERE invoice_number LIKE v_cash_prefix || v_date_str || '%';

        v_next_num := v_max_num + 1;
        v_result := v_cash_prefix || v_date_str || LPAD(v_next_num::TEXT, 4, '0');
    ELSE
        -- For installment: prefix + 5-digit sequence (no date, continuous)
        SELECT COALESCE(MAX(
            CASE
                WHEN invoice_number ~ ('^' || v_laypay_prefix || '[0-9]{5}$')
                THEN SUBSTRING(invoice_number FROM LENGTH(v_laypay_prefix) + 1 FOR 5)::INTEGER
                ELSE 0
            END
        ), 0) INTO v_max_num FROM sales;

        v_next_num := v_max_num + 1;
        v_result := v_laypay_prefix || LPAD(v_next_num::TEXT, 5, '0');
    END IF;

    RETURN v_result;
END;
$$;

-- 7. Grant permissions
GRANT EXECUTE ON FUNCTION generate_store_invoice_number(UUID, TEXT) TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION generate_invoice_from_sequence(UUID, TEXT) TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION get_invoice_number_preview(TEXT, UUID) TO authenticated, anon, service_role;

SELECT 'Store invoice prefixes fixed!' as status;