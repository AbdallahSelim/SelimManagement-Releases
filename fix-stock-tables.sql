-- =============================================
-- Fix RLS and foreign key issues for stock tables
-- This fixes the 400 Bad Request errors
-- =============================================

-- First, let's check if the tables exist and their structure
-- Then fix any missing foreign keys or RLS policies

-- 1. Check and fix stock_notifications foreign key
DO $$
BEGIN
    -- Add foreign key if it doesn't exist
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_notifications_product_id_fkey'
        AND table_name = 'stock_notifications'
    ) THEN
        ALTER TABLE stock_notifications 
        ADD CONSTRAINT stock_notifications_product_id_fkey 
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_notifications_store_id_fkey'
        AND table_name = 'stock_notifications'
    ) THEN
        ALTER TABLE stock_notifications 
        ADD CONSTRAINT stock_notifications_store_id_fkey 
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
    END IF;
END $$;

-- 2. Check and fix stock_adjustments foreign keys
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_adjustments_product_id_fkey'
        AND table_name = 'stock_adjustments'
    ) THEN
        ALTER TABLE stock_adjustments 
        ADD CONSTRAINT stock_adjustments_product_id_fkey 
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_adjustments_store_id_fkey'
        AND table_name = 'stock_adjustments'
    ) THEN
        ALTER TABLE stock_adjustments 
        ADD CONSTRAINT stock_adjustments_store_id_fkey 
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
    END IF;
END $$;

-- 3. Check and fix order_requests foreign key
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'order_requests_store_id_fkey'
        AND table_name = 'order_requests'
    ) THEN
        ALTER TABLE order_requests 
        ADD CONSTRAINT order_requests_store_id_fkey 
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
    END IF;
END $$;

-- 4. Check and fix stock_count_sessions foreign key
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_count_sessions_store_id_fkey'
        AND table_name = 'stock_count_sessions'
    ) THEN
        ALTER TABLE stock_count_sessions 
        ADD CONSTRAINT stock_count_sessions_store_id_fkey 
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
    END IF;
END $$;

-- 5. Check and fix stock_transfers foreign keys
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_transfers_from_store_id_fkey'
        AND table_name = 'stock_transfers'
    ) THEN
        ALTER TABLE stock_transfers 
        ADD CONSTRAINT stock_transfers_from_store_id_fkey 
        FOREIGN KEY (from_store_id) REFERENCES stores(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_transfers_to_store_id_fkey'
        AND table_name = 'stock_transfers'
    ) THEN
        ALTER TABLE stock_transfers 
        ADD CONSTRAINT stock_transfers_to_store_id_fkey 
        FOREIGN KEY (to_store_id) REFERENCES stores(id) ON DELETE CASCADE;
    END IF;
END $$;

-- 6. Check and fix sales_returns foreign key
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'sales_returns_sale_id_fkey'
        AND table_name = 'sales_returns'
    ) THEN
        ALTER TABLE sales_returns 
        ADD CONSTRAINT sales_returns_sale_id_fkey 
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'sales_returns_store_id_fkey'
        AND table_name = 'sales_returns'
    ) THEN
        ALTER TABLE sales_returns 
        ADD CONSTRAINT sales_returns_store_id_fkey 
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
    END IF;
END $$;

-- 7. Fix RLS policies for these tables
-- Drop existing policies and recreate them

-- stock_notifications
DROP POLICY IF EXISTS "stock_notifications_select_policy" ON stock_notifications;
DROP POLICY IF EXISTS "stock_notifications_insert_policy" ON stock_notifications;
DROP POLICY IF EXISTS "stock_notifications_update_policy" ON stock_notifications;
DROP POLICY IF EXISTS "stock_notifications_delete_policy" ON stock_notifications;

CREATE POLICY "stock_notifications_select_policy" ON stock_notifications FOR SELECT USING (true);
CREATE POLICY "stock_notifications_insert_policy" ON stock_notifications FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_notifications_update_policy" ON stock_notifications FOR UPDATE USING (true);
CREATE POLICY "stock_notifications_delete_policy" ON stock_notifications FOR DELETE USING (true);

-- stock_adjustments
DROP POLICY IF EXISTS "stock_adjustments_select_policy" ON stock_adjustments;
DROP POLICY IF EXISTS "stock_adjustments_insert_policy" ON stock_adjustments;
DROP POLICY IF EXISTS "stock_adjustments_update_policy" ON stock_adjustments;
DROP POLICY IF EXISTS "stock_adjustments_delete_policy" ON stock_adjustments;

CREATE POLICY "stock_adjustments_select_policy" ON stock_adjustments FOR SELECT USING (true);
CREATE POLICY "stock_adjustments_insert_policy" ON stock_adjustments FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_adjustments_update_policy" ON stock_adjustments FOR UPDATE USING (true);
CREATE POLICY "stock_adjustments_delete_policy" ON stock_adjustments FOR DELETE USING (true);

-- order_requests
DROP POLICY IF EXISTS "order_requests_select_policy" ON order_requests;
DROP POLICY IF EXISTS "order_requests_insert_policy" ON order_requests;
DROP POLICY IF EXISTS "order_requests_update_policy" ON order_requests;
DROP POLICY IF EXISTS "order_requests_delete_policy" ON order_requests;

CREATE POLICY "order_requests_select_policy" ON order_requests FOR SELECT USING (true);
CREATE POLICY "order_requests_insert_policy" ON order_requests FOR INSERT WITH CHECK (true);
CREATE POLICY "order_requests_update_policy" ON order_requests FOR UPDATE USING (true);
CREATE POLICY "order_requests_delete_policy" ON order_requests FOR DELETE USING (true);

-- stock_count_sessions
DROP POLICY IF EXISTS "stock_count_sessions_select_policy" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_sessions_insert_policy" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_sessions_update_policy" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_sessions_delete_policy" ON stock_count_sessions;

CREATE POLICY "stock_count_sessions_select_policy" ON stock_count_sessions FOR SELECT USING (true);
CREATE POLICY "stock_count_sessions_insert_policy" ON stock_count_sessions FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_count_sessions_update_policy" ON stock_count_sessions FOR UPDATE USING (true);
CREATE POLICY "stock_count_sessions_delete_policy" ON stock_count_sessions FOR DELETE USING (true);

-- stock_transfers
DROP POLICY IF EXISTS "stock_transfers_select_policy" ON stock_transfers;
DROP POLICY IF EXISTS "stock_transfers_insert_policy" ON stock_transfers;
DROP POLICY IF EXISTS "stock_transfers_update_policy" ON stock_transfers;
DROP POLICY IF EXISTS "stock_transfers_delete_policy" ON stock_transfers;

CREATE POLICY "stock_transfers_select_policy" ON stock_transfers FOR SELECT USING (true);
CREATE POLICY "stock_transfers_insert_policy" ON stock_transfers FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_transfers_update_policy" ON stock_transfers FOR UPDATE USING (true);
CREATE POLICY "stock_transfers_delete_policy" ON stock_transfers FOR DELETE USING (true);

-- sales_returns
DROP POLICY IF EXISTS "sales_returns_select_policy" ON sales_returns;
DROP POLICY IF EXISTS "sales_returns_insert_policy" ON sales_returns;
DROP POLICY IF EXISTS "sales_returns_update_policy" ON sales_returns;
DROP POLICY IF EXISTS "sales_returns_delete_policy" ON sales_returns;

CREATE POLICY "sales_returns_select_policy" ON sales_returns FOR SELECT USING (true);
CREATE POLICY "sales_returns_insert_policy" ON sales_returns FOR INSERT WITH CHECK (true);
CREATE POLICY "sales_returns_update_policy" ON sales_returns FOR UPDATE USING (true);
CREATE POLICY "sales_returns_delete_policy" ON sales_returns FOR DELETE USING (true);

-- 8. Check if user_profiles table has issues - fix or recreate
DO $$
BEGIN
    -- Check if user_profiles table exists
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'user_profiles') THEN
        RAISE NOTICE 'user_profiles table does not exist - creating it';
        
        CREATE TABLE user_profiles (
            id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
            full_name TEXT,
            email TEXT,
            role TEXT DEFAULT 'user',
            store_id UUID REFERENCES stores(id),
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
        
        -- Enable RLS
        ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
        
        -- Create policy
        CREATE POLICY "user_profiles_select_policy" ON user_profiles FOR SELECT USING (true);
        CREATE POLICY "user_profiles_insert_policy" ON user_profiles FOR INSERT WITH CHECK (true);
        CREATE POLICY "user_profiles_update_policy" ON user_profiles FOR UPDATE USING (true);
        CREATE POLICY "user_profiles_delete_policy" ON user_profiles FOR DELETE USING (true);
    END IF;
END $$;

-- 9. Fix stock_transfer_items foreign key if it exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'stock_transfer_items_product_id_fkey'
        AND table_name = 'stock_transfer_items'
    ) THEN
        ALTER TABLE stock_transfer_items 
        ADD CONSTRAINT stock_transfer_items_product_id_fkey 
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
    END IF;
END $$;

SELECT 'All stock table fixes applied!' as status;
