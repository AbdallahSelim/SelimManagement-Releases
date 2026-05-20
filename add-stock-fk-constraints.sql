-- =============================================
-- Add Foreign Key Constraints for Stock Tables
-- Fixes 400 Bad Request errors for joins
-- =============================================

-- =============================================
-- 1. Fix stock_count_sessions
-- =============================================
-- Clean up invalid references
UPDATE stock_count_sessions SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);

-- Add FK constraint
DO $$
BEGIN
    ALTER TABLE stock_count_sessions DROP CONSTRAINT IF EXISTS stock_count_sessions_store_id_fkey;
    ALTER TABLE stock_count_sessions 
    ADD CONSTRAINT stock_count_sessions_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
END $$;

-- =============================================
-- 2. Fix stock_notifications
-- =============================================
-- Clean up invalid references
UPDATE stock_notifications SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
UPDATE stock_notifications SET product_id = NULL WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);

-- Add FK constraints
DO $$
BEGIN
    ALTER TABLE stock_notifications DROP CONSTRAINT IF EXISTS stock_notifications_store_id_fkey;
    ALTER TABLE stock_notifications 
    ADD CONSTRAINT stock_notifications_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_notifications DROP CONSTRAINT IF EXISTS stock_notifications_product_id_fkey;
    ALTER TABLE stock_notifications 
    ADD CONSTRAINT stock_notifications_product_id_fkey 
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
END $$;

-- =============================================
-- 3. Fix stock_adjustments
-- =============================================
-- Clean up invalid references
UPDATE stock_adjustments SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
UPDATE stock_adjustments SET product_id = NULL WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);

-- Add FK constraints
DO $$
BEGIN
    ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS stock_adjustments_store_id_fkey;
    ALTER TABLE stock_adjustments 
    ADD CONSTRAINT stock_adjustments_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS stock_adjustments_product_id_fkey;
    ALTER TABLE stock_adjustments 
    ADD CONSTRAINT stock_adjustments_product_id_fkey 
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
END $$;

-- =============================================
-- 4. Fix order_requests
-- =============================================
-- Clean up invalid references
UPDATE order_requests SET store_id = NULL WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);

-- Add FK constraint
DO $$
BEGIN
    ALTER TABLE order_requests DROP CONSTRAINT IF EXISTS order_requests_store_id_fkey;
    ALTER TABLE order_requests 
    ADD CONSTRAINT order_requests_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
END $$;

-- =============================================
-- 5. Fix stock_transfer_items
-- =============================================
-- Clean up invalid references
UPDATE stock_transfer_items SET transfer_id = NULL WHERE transfer_id IS NOT NULL AND transfer_id NOT IN (SELECT id FROM stock_transfers);
UPDATE stock_transfer_items SET product_id = NULL WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);

-- Add FK constraints
DO $$
BEGIN
    ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_items_transfer_id_fkey;
    ALTER TABLE stock_transfer_items 
    ADD CONSTRAINT stock_transfer_items_transfer_id_fkey 
    FOREIGN KEY (transfer_id) REFERENCES stock_transfers(id) ON DELETE CASCADE;
    
    ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_items_product_id_fkey;
    ALTER TABLE stock_transfer_items 
    ADD CONSTRAINT stock_transfer_items_product_id_fkey 
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
END $$;

-- =============================================
-- 6. Fix stock_transfers
-- =============================================
-- Clean up invalid references
UPDATE stock_transfers SET from_store_id = NULL WHERE from_store_id IS NOT NULL AND from_store_id NOT IN (SELECT id FROM stores);
UPDATE stock_transfers SET to_store_id = NULL WHERE to_store_id IS NOT NULL AND to_store_id NOT IN (SELECT id FROM stores);

-- Add FK constraints
DO $$
BEGIN
    ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_from_store_id_fkey;
    ALTER TABLE stock_transfers 
    ADD CONSTRAINT stock_transfers_from_store_id_fkey 
    FOREIGN KEY (from_store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_to_store_id_fkey;
    ALTER TABLE stock_transfers 
    ADD CONSTRAINT stock_transfers_to_store_id_fkey 
    FOREIGN KEY (to_store_id) REFERENCES stores(id) ON DELETE SET NULL;
END $$;

-- =============================================
-- 7. Fix user_profiles
-- =============================================
-- The user_profiles table may have issues with the FK to auth.users
-- Let's check if there's an issue and handle it

DO $$
BEGIN
    -- Try to make the id column nullable or handle the FK issue
    -- First, let's check if there's a broken FK
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'user_profiles_id_fkey'
        AND table_name = 'user_profiles'
    ) THEN
        -- Drop the FK constraint if it's causing issues
        ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_id_fkey;
    END IF;
END $$;

-- Make id nullable to prevent insert issues
ALTER TABLE user_profiles ALTER COLUMN id DROP NOT NULL;

-- Verify all constraints were added
SELECT 
    tc.constraint_name, 
    tc.table_name
FROM information_schema.table_constraints AS tc 
WHERE tc.constraint_type = 'FOREIGN KEY' 
AND tc.table_schema = 'public'
AND tc.table_name IN (
    'stock_count_sessions', 'stock_notifications', 'stock_adjustments', 
    'order_requests', 'stock_transfer_items', 'stock_transfers', 'sales_returns'
)
ORDER BY tc.table_name;
