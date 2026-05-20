-- =============================================
-- Complete RLS and Foreign Key Fix
-- Fixes 400 Bad Request errors for all stock tables
-- =============================================

-- =============================================
-- First: Drop all existing policies and recreate
-- =============================================

-- Drop policies for stock_count_sessions
DROP POLICY IF EXISTS "Stock count sessions are viewable" ON stock_count_sessions;
DROP POLICY IF EXISTS "Stock count sessions are insertable" ON stock_count_sessions;
DROP POLICY IF EXISTS "Stock count sessions are updatable" ON stock_count_sessions;
DROP POLICY IF EXISTS "Stock count sessions are deletable" ON stock_count_sessions;

-- Drop policies for stock_notifications
DROP POLICY IF EXISTS "Stock notifications are viewable" ON stock_notifications;
DROP POLICY IF EXISTS "Stock notifications are insertable" ON stock_notifications;
DROP POLICY IF EXISTS "Stock notifications are updatable" ON stock_notifications;
DROP POLICY IF EXISTS "Stock notifications are deletable" ON stock_notifications;

-- Drop policies for stock_adjustments
DROP POLICY IF EXISTS "Stock adjustments are viewable" ON stock_adjustments;
DROP POLICY IF EXISTS "Stock adjustments are insertable" ON stock_adjustments;
DROP POLICY IF EXISTS "Stock adjustments are updatable" ON stock_adjustments;
DROP POLICY IF EXISTS "Stock adjustments are deletable" ON stock_adjustments;

-- Drop policies for order_requests
DROP POLICY IF EXISTS "Order requests are viewable" ON order_requests;
DROP POLICY IF EXISTS "Order requests are insertable" ON order_requests;
DROP POLICY IF EXISTS "Order requests are updatable" ON order_requests;
DROP POLICY IF EXISTS "Order requests are deletable" ON order_requests;

-- Drop policies for stock_transfers
DROP POLICY IF EXISTS "Stock transfers are viewable" ON stock_transfers;
DROP POLICY IF EXISTS "Stock transfers are insertable" ON stock_transfers;
DROP POLICY IF EXISTS "Stock transfers are updatable" ON stock_transfers;
DROP POLICY IF EXISTS "Stock transfers are deletable" ON stock_transfers;

-- Drop policies for stock_transfer_items
DROP POLICY IF EXISTS "Stock transfer items are viewable" ON stock_transfer_items;
DROP POLICY IF EXISTS "Stock transfer items are insertable" ON stock_transfer_items;
DROP POLICY IF EXISTS "Stock transfer items are updatable" ON stock_transfer_items;
DROP POLICY IF EXISTS "Stock transfer items are deletable" ON stock_transfer_items;

-- Drop policies for sales_returns
DROP POLICY IF EXISTS "Allow all authenticated users to view returns" ON sales_returns;
DROP POLICY IF EXISTS "Allow all authenticated users to insert returns" ON sales_returns;
DROP POLICY IF EXISTS "Allow all authenticated users to update returns" ON sales_returns;
DROP POLICY IF EXISTS "Allow all authenticated users to delete returns" ON sales_returns;

-- =============================================
-- Create permissive RLS policies for all
-- =============================================

-- stock_count_sessions
CREATE POLICY "Stock count sessions are viewable" ON stock_count_sessions FOR SELECT USING (true);
CREATE POLICY "Stock count sessions are insertable" ON stock_count_sessions FOR INSERT WITH CHECK (true);
CREATE POLICY "Stock count sessions are updatable" ON stock_count_sessions FOR UPDATE USING (true);
CREATE POLICY "Stock count sessions are deletable" ON stock_count_sessions FOR DELETE USING (true);

-- stock_notifications
CREATE POLICY "Stock notifications are viewable" ON stock_notifications FOR SELECT USING (true);
CREATE POLICY "Stock notifications are insertable" ON stock_notifications FOR INSERT WITH CHECK (true);
CREATE POLICY "Stock notifications are updatable" ON stock_notifications FOR UPDATE USING (true);
CREATE POLICY "Stock notifications are deletable" ON stock_notifications FOR DELETE USING (true);

-- stock_adjustments
CREATE POLICY "Stock adjustments are viewable" ON stock_adjustments FOR SELECT USING (true);
CREATE POLICY "Stock adjustments are insertable" ON stock_adjustments FOR INSERT WITH CHECK (true);
CREATE POLICY "Stock adjustments are updatable" ON stock_adjustments FOR UPDATE USING (true);
CREATE POLICY "Stock adjustments are deletable" ON stock_adjustments FOR DELETE USING (true);

-- order_requests
CREATE POLICY "Order requests are viewable" ON order_requests FOR SELECT USING (true);
CREATE POLICY "Order requests are insertable" ON order_requests FOR INSERT WITH CHECK (true);
CREATE POLICY "Order requests are updatable" ON order_requests FOR UPDATE USING (true);
CREATE POLICY "Order requests are deletable" ON order_requests FOR DELETE USING (true);

-- stock_transfers
CREATE POLICY "Stock transfers are viewable" ON stock_transfers FOR SELECT USING (true);
CREATE POLICY "Stock transfers are insertable" ON stock_transfers FOR INSERT WITH CHECK (true);
CREATE POLICY "Stock transfers are updatable" ON stock_transfers FOR UPDATE USING (true);
CREATE POLICY "Stock transfers are deletable" ON stock_transfers FOR DELETE USING (true);

-- stock_transfer_items
CREATE POLICY "Stock transfer items are viewable" ON stock_transfer_items FOR SELECT USING (true);
CREATE POLICY "Stock transfer items are insertable" ON stock_transfer_items FOR INSERT WITH CHECK (true);
CREATE POLICY "Stock transfer items are updatable" ON stock_transfer_items FOR UPDATE USING (true);
CREATE POLICY "Stock transfer items are deletable" ON stock_transfer_items FOR DELETE USING (true);

-- sales_returns
CREATE POLICY "Allow all authenticated users to view returns" ON sales_returns FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow all authenticated users to insert returns" ON sales_returns FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow all authenticated users to update returns" ON sales_returns FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow all authenticated users to delete returns" ON sales_returns FOR DELETE USING (true);

-- =============================================
-- Add Foreign Key Constraints
-- =============================================

-- Fix stock_count_sessions
UPDATE stock_count_sessions SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
ALTER TABLE stock_count_sessions DROP CONSTRAINT IF EXISTS stock_count_sessions_store_id_fkey;
ALTER TABLE stock_count_sessions ADD CONSTRAINT stock_count_sessions_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;

-- Fix stock_notifications
UPDATE stock_notifications SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
UPDATE stock_notifications SET product_id = NULL WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
ALTER TABLE stock_notifications DROP CONSTRAINT IF EXISTS stock_notifications_store_id_fkey;
ALTER TABLE stock_notifications ADD CONSTRAINT stock_notifications_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
ALTER TABLE stock_notifications DROP CONSTRAINT IF EXISTS stock_notifications_product_id_fkey;
ALTER TABLE stock_notifications ADD CONSTRAINT stock_notifications_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;

-- Fix stock_adjustments
UPDATE stock_adjustments SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
UPDATE stock_adjustments SET product_id = NULL WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS stock_adjustments_store_id_fkey;
ALTER TABLE stock_adjustments ADD CONSTRAINT stock_adjustments_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS stock_adjustments_product_id_fkey;
ALTER TABLE stock_adjustments ADD CONSTRAINT stock_adjustments_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;

-- Fix order_requests
UPDATE order_requests SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
ALTER TABLE order_requests DROP CONSTRAINT IF EXISTS order_requests_store_id_fkey;
ALTER TABLE order_requests ADD CONSTRAINT order_requests_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;

-- Fix stock_transfer_items
UPDATE stock_transfer_items SET transfer_id = NULL WHERE transfer_id IS NOT NULL AND transfer_id NOT IN (SELECT id FROM stock_transfers);
UPDATE stock_transfer_items SET product_id = NULL WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_items_transfer_id_fkey;
ALTER TABLE stock_transfer_items ADD CONSTRAINT stock_transfer_items_transfer_id_fkey FOREIGN KEY (transfer_id) REFERENCES stock_transfers(id) ON DELETE CASCADE;
ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_items_product_id_fkey;
ALTER TABLE stock_transfer_items ADD CONSTRAINT stock_transfer_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;

-- Fix stock_transfers
UPDATE stock_transfers SET from_store_id = NULL WHERE from_store_id IS NOT NULL AND from_store_id NOT IN (SELECT id FROM stores);
UPDATE stock_transfers SET to_store_id = NULL WHERE to_store_id IS NOT NULL AND to_store_id NOT IN (SELECT id FROM stores);
ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_from_store_id_fkey;
ALTER TABLE stock_transfers ADD CONSTRAINT stock_transfers_from_store_id_fkey FOREIGN KEY (from_store_id) REFERENCES stores(id) ON DELETE SET NULL;
ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_to_store_id_fkey;
ALTER TABLE stock_transfers ADD CONSTRAINT stock_transfers_to_store_id_fkey FOREIGN KEY (to_store_id) REFERENCES stores(id) ON DELETE SET NULL;

-- Fix sales_returns
ALTER TABLE sales_returns DROP CONSTRAINT IF EXISTS sales_returns_sale_id_fkey;
ALTER TABLE sales_returns ADD CONSTRAINT sales_returns_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE;

-- =============================================
-- Fix user_profiles (for 500 error)
-- =============================================
ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_id_fkey;

-- Add missing columns (but DON'T modify the id column - it's the PK)
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS full_name VARCHAR(200);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- =============================================
-- Grant permissions
-- =============================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- Verify
SELECT 'RLS and FK fixes applied!' as status;
