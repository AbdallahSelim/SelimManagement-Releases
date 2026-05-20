-- =============================================
-- Comprehensive SQL Fix for Database Schema Issues
-- Fixes 400 Bad Request errors for stock and sales tables
-- =============================================

-- =============================================
-- 1. Fix stock_transfers table
-- =============================================
-- Add columns WITHOUT foreign key constraint first (to avoid FK validation errors)
ALTER TABLE stock_transfers
ADD COLUMN IF NOT EXISTS transfer_number VARCHAR(50) UNIQUE NOT NULL;

-- Add status column if missing
ALTER TABLE stock_transfers
ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'pending';

-- Add created_by column if missing
ALTER TABLE stock_transfers
ADD COLUMN IF NOT EXISTS created_by UUID;

-- Add notes column if missing
ALTER TABLE stock_transfers
ADD COLUMN IF NOT EXISTS notes TEXT;

-- Add from_store_id and to_store_id columns WITHOUT foreign key (will add FK separately)
ALTER TABLE stock_transfers
ADD COLUMN IF NOT EXISTS from_store_id UUID;

ALTER TABLE stock_transfers
ADD COLUMN IF NOT EXISTS to_store_id UUID;

-- =============================================
-- 2. Fix order_requests table
-- =============================================
ALTER TABLE order_requests
ADD COLUMN IF NOT EXISTS request_number VARCHAR(50) UNIQUE NOT NULL;

-- Add status column if missing  
ALTER TABLE order_requests
ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'pending';

-- Add created_by column if missing
ALTER TABLE order_requests
ADD COLUMN IF NOT EXISTS created_by UUID;

-- Add notes column if missing
ALTER TABLE order_requests
ADD COLUMN IF NOT EXISTS notes TEXT;

-- Add store_id column WITHOUT foreign key constraint
ALTER TABLE order_requests
ADD COLUMN IF NOT EXISTS store_id UUID;

-- =============================================
-- 3. Fix stock_notifications table
-- =============================================
ALTER TABLE stock_notifications
ADD COLUMN IF NOT EXISTS product_id UUID;

ALTER TABLE stock_notifications
ADD COLUMN IF NOT EXISTS store_id UUID;

ALTER TABLE stock_notifications
ADD COLUMN IF NOT EXISTS notification_type VARCHAR(50) NOT NULL;

ALTER TABLE stock_notifications
ADD COLUMN IF NOT EXISTS message TEXT;

ALTER TABLE stock_notifications
ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT false;

ALTER TABLE stock_notifications
ADD COLUMN IF NOT EXISTS is_resolved BOOLEAN DEFAULT false;

ALTER TABLE stock_notifications
ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP WITH TIME ZONE;

-- =============================================
-- 4. Fix stock_adjustments table
-- =============================================
ALTER TABLE stock_adjustments
ADD COLUMN IF NOT EXISTS product_id UUID;

ALTER TABLE stock_adjustments
ADD COLUMN IF NOT EXISTS store_id UUID;

ALTER TABLE stock_adjustments
ADD COLUMN IF NOT EXISTS adjustment_type VARCHAR(20);

ALTER TABLE stock_adjustments
ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 0;

ALTER TABLE stock_adjustments
ADD COLUMN IF NOT EXISTS reason TEXT;

ALTER TABLE stock_adjustments
ADD COLUMN IF NOT EXISTS created_by UUID;

-- =============================================
-- 5. Fix stock_count_sessions table
-- =============================================
ALTER TABLE stock_count_sessions
ADD COLUMN IF NOT EXISTS store_id UUID;

ALTER TABLE stock_count_sessions
ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'in_progress';

ALTER TABLE stock_count_sessions
ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE stock_count_sessions
ADD COLUMN IF NOT EXISTS created_by UUID;

-- =============================================
-- 6. Fix stock_transfer_items table
-- =============================================
ALTER TABLE stock_transfer_items
ADD COLUMN IF NOT EXISTS transfer_id UUID;

ALTER TABLE stock_transfer_items
ADD COLUMN IF NOT EXISTS product_id UUID;

ALTER TABLE stock_transfer_items
ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;

-- =============================================
-- 7. Fix user_profiles table (for 500 errors)
-- =============================================
-- Add full_name and email columns
ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS full_name VARCHAR(200);

ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS email VARCHAR(255);

ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS phone VARCHAR(20);

ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- =============================================
-- 8. Fix sales_returns table
-- =============================================
-- Add store_id if missing (without FK first)
ALTER TABLE sales_returns
ADD COLUMN IF NOT EXISTS store_id UUID;

-- Add returned_by if missing (no FK constraint)
ALTER TABLE sales_returns
ADD COLUMN IF NOT EXISTS returned_by UUID;

-- Add created_at if missing
ALTER TABLE sales_returns
ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- =============================================
-- 9. Add foreign keys WHERE VALID (with data cleanup)
-- =============================================

-- Clean up invalid references in stock_transfers BEFORE adding FK
UPDATE stock_transfers SET from_store_id = NULL WHERE from_store_id IS NOT NULL AND from_store_id NOT IN (SELECT id FROM stores);
UPDATE stock_transfers SET to_store_id = NULL WHERE to_store_id IS NOT NULL AND to_store_id NOT IN (SELECT id FROM stores);

-- Now add foreign key constraints
DO $$ 
BEGIN
    -- Drop existing FK if exists (to recreate with correct constraint)
    ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_from_store_id_fkey;
    ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_to_store_id_fkey;
    
    -- Add new FK constraints
    ALTER TABLE stock_transfers 
    ADD CONSTRAINT stock_transfers_from_store_id_fkey 
    FOREIGN KEY (from_store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_transfers 
    ADD CONSTRAINT stock_transfers_to_store_id_fkey 
    FOREIGN KEY (to_store_id) REFERENCES stores(id) ON DELETE SET NULL;
END $$;

-- Clean up order_requests
UPDATE order_requests SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);

-- Add FK for order_requests
DO $$
BEGIN
    ALTER TABLE order_requests DROP CONSTRAINT IF EXISTS order_requests_store_id_fkey;
    ALTER TABLE order_requests 
    ADD CONSTRAINT order_requests_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
END $$;

-- =============================================
-- 10. Add indexes for better query performance
-- =============================================
CREATE INDEX IF NOT EXISTS idx_stock_transfers_transfer_number ON stock_transfers(transfer_number);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_from_store ON stock_transfers(from_store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_to_store ON stock_transfers(to_store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_status ON stock_transfers(status);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_created_at ON stock_transfers(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_requests_request_number ON order_requests(request_number);
CREATE INDEX IF NOT EXISTS idx_order_requests_store ON order_requests(store_id);
CREATE INDEX IF NOT EXISTS idx_order_requests_status ON order_requests(status);
CREATE INDEX IF NOT EXISTS idx_order_requests_created_at ON order_requests(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_notifications_product ON stock_notifications(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_store ON stock_notifications(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_is_read ON stock_notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_created_at ON stock_notifications(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_product ON stock_adjustments(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_store ON stock_adjustments(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_created_at ON stock_adjustments(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_store ON stock_count_sessions(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_status ON stock_count_sessions(status);
CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_created_at ON stock_count_sessions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_transfer ON stock_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_product ON stock_transfer_items(product_id);

CREATE INDEX IF NOT EXISTS idx_sales_returns_store_id ON sales_returns(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_returns_created_at ON sales_returns(created_at DESC);

-- =============================================
-- 11. Enable RLS on new tables if not already enabled
-- =============================================
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_returns ENABLE ROW LEVEL SECURITY;

-- =============================================
-- 12. Create RLS policies (allow all operations)
-- =============================================

-- stock_transfers policies
DROP POLICY IF EXISTS "Stock transfers are viewable" ON stock_transfers;
DROP POLICY IF EXISTS "Stock transfers are insertable" ON stock_transfers;
DROP POLICY IF EXISTS "Stock transfers are updatable" ON stock_transfers;
CREATE POLICY "Stock transfers are viewable" ON stock_transfers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock transfers are insertable" ON stock_transfers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock transfers are updatable" ON stock_transfers FOR UPDATE TO authenticated USING (true);

-- stock_transfer_items policies
DROP POLICY IF EXISTS "Stock transfer items are viewable" ON stock_transfer_items;
DROP POLICY IF EXISTS "Stock transfer items are insertable" ON stock_transfer_items;
DROP POLICY IF EXISTS "Stock transfer items are updatable" ON stock_transfer_items;
CREATE POLICY "Stock transfer items are viewable" ON stock_transfer_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock transfer items are insertable" ON stock_transfer_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock transfer items are updatable" ON stock_transfer_items FOR UPDATE TO authenticated USING (true);

-- stock_count_sessions policies
DROP POLICY IF EXISTS "Stock count sessions are viewable" ON stock_count_sessions;
DROP POLICY IF EXISTS "Stock count sessions are insertable" ON stock_count_sessions;
DROP POLICY IF EXISTS "Stock count sessions are updatable" ON stock_count_sessions;
CREATE POLICY "Stock count sessions are viewable" ON stock_count_sessions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock count sessions are insertable" ON stock_count_sessions FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock count sessions are updatable" ON stock_count_sessions FOR UPDATE TO authenticated USING (true);

-- stock_notifications policies
DROP POLICY IF EXISTS "Stock notifications are viewable" ON stock_notifications;
DROP POLICY IF EXISTS "Stock notifications are insertable" ON stock_notifications;
DROP POLICY IF EXISTS "Stock notifications are updatable" ON stock_notifications;
CREATE POLICY "Stock notifications are viewable" ON stock_notifications FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock notifications are insertable" ON stock_notifications FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock notifications are updatable" ON stock_notifications FOR UPDATE TO authenticated USING (true);

-- order_requests policies
DROP POLICY IF EXISTS "Order requests are viewable" ON order_requests;
DROP POLICY IF EXISTS "Order requests are insertable" ON order_requests;
DROP POLICY IF EXISTS "Order requests are updatable" ON order_requests;
CREATE POLICY "Order requests are viewable" ON order_requests FOR SELECT TO authenticated USING (true);
CREATE POLICY "Order requests are insertable" ON order_requests FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Order requests are updatable" ON order_requests FOR UPDATE TO authenticated USING (true);

-- stock_adjustments policies
DROP POLICY IF EXISTS "Stock adjustments are viewable" ON stock_adjustments;
DROP POLICY IF EXISTS "Stock adjustments are insertable" ON stock_adjustments;
DROP POLICY IF EXISTS "Stock adjustments are updatable" ON stock_adjustments;
CREATE POLICY "Stock adjustments are viewable" ON stock_adjustments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock adjustments are insertable" ON stock_adjustments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock adjustments are updatable" ON stock_adjustments FOR UPDATE TO authenticated USING (true);

-- user_profiles policies
DROP POLICY IF EXISTS "User profiles are viewable" ON user_profiles;
DROP POLICY IF EXISTS "User profiles are insertable" ON user_profiles;
DROP POLICY IF EXISTS "User profiles are updatable" ON user_profiles;
CREATE POLICY "User profiles are viewable" ON user_profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "User profiles are insertable" ON user_profiles FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "User profiles are updatable" ON user_profiles FOR UPDATE TO authenticated USING (true);

-- sales_returns policies
DROP POLICY IF EXISTS "Allow all authenticated users to view returns" ON sales_returns;
DROP POLICY IF EXISTS "Allow all authenticated users to insert returns" ON sales_returns;
CREATE POLICY "Allow all authenticated users to view returns" ON sales_returns FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow all authenticated users to insert returns" ON sales_returns FOR INSERT TO authenticated WITH CHECK (true);

-- =============================================
-- 13. Grant permissions
-- =============================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- =============================================
-- Final status message
-- =============================================
SELECT 'Database schema fixes applied successfully!' as status;
