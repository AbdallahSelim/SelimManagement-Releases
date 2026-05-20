-- =============================================
-- Fix stock tables WITHOUT adding foreign keys
-- (due to orphaned records in some tables)
-- This fixes RLS only
-- =============================================

-- Just add RLS policies without foreign key constraints
-- This will fix the 400 Bad Request errors

-- stock_notifications RLS
DROP POLICY IF EXISTS "stock_notifications_select_policy" ON stock_notifications;
DROP POLICY IF EXISTS "stock_notifications_insert_policy" ON stock_notifications;
CREATE POLICY "stock_notifications_select_policy" ON stock_notifications FOR SELECT USING (true);
CREATE POLICY "stock_notifications_insert_policy" ON stock_notifications FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_notifications_update_policy" ON stock_notifications FOR UPDATE USING (true);
CREATE POLICY "stock_notifications_delete_policy" ON stock_notifications FOR DELETE USING (true);

-- stock_adjustments RLS
DROP POLICY IF EXISTS "stock_adjustments_select_policy" ON stock_adjustments;
DROP POLICY IF EXISTS "stock_adjustments_insert_policy" ON stock_adjustments;
CREATE POLICY "stock_adjustments_select_policy" ON stock_adjustments FOR SELECT USING (true);
CREATE POLICY "stock_adjustments_insert_policy" ON stock_adjustments FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_adjustments_update_policy" ON stock_adjustments FOR UPDATE USING (true);
CREATE POLICY "stock_adjustments_delete_policy" ON stock_adjustments FOR DELETE USING (true);

-- order_requests RLS
DROP POLICY IF EXISTS "order_requests_select_policy" ON order_requests;
DROP POLICY IF EXISTS "order_requests_insert_policy" ON order_requests;
CREATE POLICY "order_requests_select_policy" ON order_requests FOR SELECT USING (true);
CREATE POLICY "order_requests_insert_policy" ON order_requests FOR INSERT WITH CHECK (true);
CREATE POLICY "order_requests_update_policy" ON order_requests FOR UPDATE USING (true);
CREATE POLICY "order_requests_delete_policy" ON order_requests FOR DELETE USING (true);

-- stock_count_sessions RLS
DROP POLICY IF EXISTS "stock_count_sessions_select_policy" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_sessions_insert_policy" ON stock_count_sessions;
CREATE POLICY "stock_count_sessions_select_policy" ON stock_count_sessions FOR SELECT USING (true);
CREATE POLICY "stock_count_sessions_insert_policy" ON stock_count_sessions FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_count_sessions_update_policy" ON stock_count_sessions FOR UPDATE USING (true);
CREATE POLICY "stock_count_sessions_delete_policy" ON stock_count_sessions FOR DELETE USING (true);

-- stock_transfers RLS
DROP POLICY IF EXISTS "stock_transfers_select_policy" ON stock_transfers;
DROP POLICY IF EXISTS "stock_transfers_insert_policy" ON stock_transfers;
CREATE POLICY "stock_transfers_select_policy" ON stock_transfers FOR SELECT USING (true);
CREATE POLICY "stock_transfers_insert_policy" ON stock_transfers FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_transfers_update_policy" ON stock_transfers FOR UPDATE USING (true);
CREATE POLICY "stock_transfers_delete_policy" ON stock_transfers FOR DELETE USING (true);

-- sales_returns RLS
DROP POLICY IF EXISTS "sales_returns_select_policy" ON sales_returns;
DROP POLICY IF EXISTS "sales_returns_insert_policy" ON sales_returns;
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

SELECT 'Stock table RLS policies fixed!' as status;
