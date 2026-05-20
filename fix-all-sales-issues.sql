-- =============================================
-- Complete Fix for All Issues (SAFE VERSION)
-- Run this in Supabase SQL Editor
-- =============================================

-- =============================================
-- PART 1: Fix stores table - Add missing invoice columns
-- =============================================
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'cash_invoice_prefix') THEN
        ALTER TABLE stores ADD COLUMN cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'laybuy_invoice_prefix') THEN
        ALTER TABLE stores ADD COLUMN laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'cash_daily_counter') THEN
        ALTER TABLE stores ADD COLUMN cash_daily_counter INTEGER DEFAULT 1;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'laybuy_counter') THEN
        ALTER TABLE stores ADD COLUMN laybuy_counter INTEGER DEFAULT 1;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'last_cash_date') THEN
        ALTER TABLE stores ADD COLUMN last_cash_date DATE;
    END IF;
END $$;

UPDATE stores 
SET 
    cash_invoice_prefix = COALESCE(cash_invoice_prefix, 'C'),
    laybuy_invoice_prefix = COALESCE(laybuy_invoice_prefix, 'N'),
    cash_daily_counter = COALESCE(cash_daily_counter, 1),
    laybuy_counter = COALESCE(laybuy_counter, 1)
WHERE cash_invoice_prefix IS NULL 
   OR laybuy_invoice_prefix IS NULL 
   OR cash_daily_counter IS NULL 
   OR laybuy_counter IS NULL;

-- =============================================
-- PART 2: Fix products table - Add bulk pricing columns
-- =============================================
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'products' AND column_name = 'bulk_price') THEN
        ALTER TABLE products ADD COLUMN bulk_price DECIMAL(10,2) DEFAULT 0;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'products' AND column_name = 'min_qty_for_discount') THEN
        ALTER TABLE products ADD COLUMN min_qty_for_discount INTEGER DEFAULT 1;
    END IF;
END $$;

-- =============================================
-- PART 3: Fix process_sale_with_accounting function
-- =============================================
DROP FUNCTION IF EXISTS process_sale_with_accounting(
    VARCHAR, DECIMAL, DECIMAL, DECIMAL, UUID, VARCHAR, UUID, JSONB, 
    VARCHAR, UUID, DATE, INTEGER
);

CREATE OR REPLACE FUNCTION process_sale_with_accounting(
    p_sale_type VARCHAR(20),
    p_total_amount DECIMAL(12,2),
    p_down_payment DECIMAL(12,2),
    p_amount_received DECIMAL(12,2),
    p_customer_id UUID,
    p_customer_name VARCHAR(200),
    p_store_id UUID,
    p_items JSONB,
    p_payment_method VARCHAR(20) DEFAULT NULL,
    p_created_by UUID DEFAULT NULL,
    p_due_date DATE DEFAULT NULL,
    p_months INTEGER DEFAULT 1
)
RETURNS UUID AS $$
DECLARE
    v_sale_id UUID;
    v_invoice_number VARCHAR(50);
    v_item JSONB;
BEGIN
    v_invoice_number := 'SALE-' || TO_CHAR(NOW(), 'YYYYMMDD-HH24MISS');
    
    INSERT INTO sales (
        invoice_number, sale_type, customer_id, customer_name,
        total_amount, paid_amount, remaining_amount, down_payment,
        status, store_id, created_by
    ) VALUES (
        v_invoice_number, p_sale_type, p_customer_id, p_customer_name,
        p_total_amount,
        CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
        CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
        CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
        CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
        p_store_id, p_created_by
    ) RETURNING id INTO v_sale_id;
    
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, total_price)
        VALUES (v_sale_id, (v_item->>'product_id')::uuid, v_item->>'product_name', (v_item->>'qty')::integer, (v_item->>'price')::decimal, (v_item->>'subtotal')::decimal);
    END LOOP;
    
    RETURN v_sale_id;
EXCEPTION WHEN OTHERS THEN
    RAISE;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO authenticated;
GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO anon;

-- =============================================
-- PART 4: Fix stock table RLS (no foreign keys due to orphaned data)
-- =============================================

-- stock_notifications RLS
DROP POLICY IF EXISTS "stock_notifications_select_policy" ON stock_notifications;
CREATE POLICY "stock_notifications_select_policy" ON stock_notifications FOR SELECT USING (true);
CREATE POLICY "stock_notifications_insert_policy" ON stock_notifications FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_notifications_update_policy" ON stock_notifications FOR UPDATE USING (true);
CREATE POLICY "stock_notifications_delete_policy" ON stock_notifications FOR DELETE USING (true);

-- stock_adjustments RLS
DROP POLICY IF EXISTS "stock_adjustments_select_policy" ON stock_adjustments;
CREATE POLICY "stock_adjustments_select_policy" ON stock_adjustments FOR SELECT USING (true);
CREATE POLICY "stock_adjustments_insert_policy" ON stock_adjustments FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_adjustments_update_policy" ON stock_adjustments FOR UPDATE USING (true);
CREATE POLICY "stock_adjustments_delete_policy" ON stock_adjustments FOR DELETE USING (true);

-- order_requests RLS
DROP POLICY IF EXISTS "order_requests_select_policy" ON order_requests;
CREATE POLICY "order_requests_select_policy" ON order_requests FOR SELECT USING (true);
CREATE POLICY "order_requests_insert_policy" ON order_requests FOR INSERT WITH CHECK (true);
CREATE POLICY "order_requests_update_policy" ON order_requests FOR UPDATE USING (true);
CREATE POLICY "order_requests_delete_policy" ON order_requests FOR DELETE USING (true);

-- stock_count_sessions RLS
DROP POLICY IF EXISTS "stock_count_sessions_select_policy" ON stock_count_sessions;
CREATE POLICY "stock_count_sessions_select_policy" ON stock_count_sessions FOR SELECT USING (true);
CREATE POLICY "stock_count_sessions_insert_policy" ON stock_count_sessions FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_count_sessions_update_policy" ON stock_count_sessions FOR UPDATE USING (true);
CREATE POLICY "stock_count_sessions_delete_policy" ON stock_count_sessions FOR DELETE USING (true);

-- stock_transfers RLS
DROP POLICY IF EXISTS "stock_transfers_select_policy" ON stock_transfers;
CREATE POLICY "stock_transfers_select_policy" ON stock_transfers FOR SELECT USING (true);
CREATE POLICY "stock_transfers_insert_policy" ON stock_transfers FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_transfers_update_policy" ON stock_transfers FOR UPDATE USING (true);
CREATE POLICY "stock_transfers_delete_policy" ON stock_transfers FOR DELETE USING (true);

-- sales_returns RLS
DROP POLICY IF EXISTS "sales_returns_select_policy" ON sales_returns;
CREATE POLICY "sales_returns_select_policy" ON sales_returns FOR SELECT USING (true);
CREATE POLICY "sales_returns_insert_policy" ON sales_returns FOR INSERT WITH CHECK (true);
CREATE POLICY "sales_returns_update_policy" ON sales_returns FOR UPDATE USING (true);
CREATE POLICY "sales_returns_delete_policy" ON sales_returns FOR DELETE USING (true);

-- Fix user_profiles table
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'user_profiles') THEN
        CREATE TABLE user_profiles (
            id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
            full_name TEXT,
            email TEXT,
            role TEXT DEFAULT 'user',
            store_id UUID REFERENCES stores(id),
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
        ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
        CREATE POLICY "user_profiles_select_policy" ON user_profiles FOR SELECT USING (true);
        CREATE POLICY "user_profiles_insert_policy" ON user_profiles FOR INSERT WITH CHECK (true);
        CREATE POLICY "user_profiles_update_policy" ON user_profiles FOR UPDATE USING (true);
    END IF;
END $$;

SELECT 'All fixes applied successfully!' as status;
