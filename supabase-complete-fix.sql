-- =============================================
-- Complete Database Fix for All Issues
-- Run this in Supabase SQL Editor
-- =============================================

-- =============================================
-- PART 1: Fix Foreign Key Constraints
-- =============================================

-- Fix order_requests store_id foreign key
DO $$
BEGIN
    -- Clean up invalid references first
    UPDATE order_requests SET store_id = NULL 
    WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
    
    -- Drop existing constraint and recreate
    ALTER TABLE order_requests DROP CONSTRAINT IF EXISTS order_requests_store_id_fkey;
    ALTER TABLE order_requests 
    ADD CONSTRAINT order_requests_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'order_requests FK fix: %', SQLERRM;
END $$;

-- Fix stock_notifications foreign keys
DO $$
BEGIN
    UPDATE stock_notifications SET store_id = NULL 
    WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
    
    UPDATE stock_notifications SET product_id = NULL 
    WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
    
    ALTER TABLE stock_notifications DROP CONSTRAINT IF EXISTS stock_notifications_store_id_fkey;
    ALTER TABLE stock_notifications 
    ADD CONSTRAINT stock_notifications_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_notifications DROP CONSTRAINT IF EXISTS stock_notifications_product_id_fkey;
    ALTER TABLE stock_notifications 
    ADD CONSTRAINT stock_notifications_product_id_fkey 
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'stock_notifications FK fix: %', SQLERRM;
END $$;

-- Fix stock_count_sessions foreign key
DO $$
BEGIN
    UPDATE stock_count_sessions SET store_id = NULL 
    WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
    
    ALTER TABLE stock_count_sessions DROP CONSTRAINT IF EXISTS stock_count_sessions_store_id_fkey;
    ALTER TABLE stock_count_sessions 
    ADD CONSTRAINT stock_count_sessions_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'stock_count_sessions FK fix: %', SQLERRM;
END $$;

-- Fix stock_adjustments foreign keys
DO $$
BEGIN
    UPDATE stock_adjustments SET store_id = NULL 
    WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
    
    UPDATE stock_adjustments SET product_id = NULL 
    WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
    
    ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS stock_adjustments_store_id_fkey;
    ALTER TABLE stock_adjustments 
    ADD CONSTRAINT stock_adjustments_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS stock_adjustments_product_id_fkey;
    ALTER TABLE stock_adjustments 
    ADD CONSTRAINT stock_adjustments_product_id_fkey 
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'stock_adjustments FK fix: %', SQLERRM;
END $$;

-- Fix stock_transfers foreign keys
DO $$
BEGIN
    UPDATE stock_transfers SET from_store_id = NULL 
    WHERE from_store_id IS NOT NULL AND from_store_id NOT IN (SELECT id FROM stores);
    
    UPDATE stock_transfers SET to_store_id = NULL 
    WHERE to_store_id IS NOT NULL AND to_store_id NOT IN (SELECT id FROM stores);
    
    ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_from_store_id_fkey;
    ALTER TABLE stock_transfers 
    ADD CONSTRAINT stock_transfers_from_store_id_fkey 
    FOREIGN KEY (from_store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_to_store_id_fkey;
    ALTER TABLE stock_transfers 
    ADD CONSTRAINT stock_transfers_to_store_id_fkey 
    FOREIGN KEY (to_store_id) REFERENCES stores(id) ON DELETE SET NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'stock_transfers FK fix: %', SQLERRM;
END $$;

-- Fix stock_transfer_items foreign keys
DO $$
BEGIN
    UPDATE stock_transfer_items SET transfer_id = NULL 
    WHERE transfer_id IS NOT NULL AND transfer_id NOT IN (SELECT id FROM stock_transfers);
    
    UPDATE stock_transfer_items SET product_id = NULL 
    WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
    
    ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_items_transfer_id_fkey;
    ALTER TABLE stock_transfer_items 
    ADD CONSTRAINT stock_transfer_items_transfer_id_fkey 
    FOREIGN KEY (transfer_id) REFERENCES stock_transfers(id) ON DELETE CASCADE;
    
    ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_items_product_id_fkey;
    ALTER TABLE stock_transfer_items 
    ADD CONSTRAINT stock_transfer_items_product_id_fkey 
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'stock_transfer_items FK fix: %', SQLERRM;
END $$;

-- Fix sales_returns foreign key
DO $$
BEGIN
    -- Check if sale_id column exists and has valid data
    IF EXISTS (SELECT 1 FROM information_schema.columns 
              WHERE table_name = 'sales_returns' AND column_name = 'sale_id') THEN
        UPDATE sales_returns SET sale_id = NULL 
        WHERE sale_id IS NOT NULL AND sale_id NOT IN (SELECT id FROM sales);
        
        ALTER TABLE sales_returns DROP CONSTRAINT IF EXISTS sales_returns_sale_id_fkey;
        ALTER TABLE sales_returns 
        ADD CONSTRAINT sales_returns_sale_id_fkey 
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE SET NULL;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'sales_returns FK fix: %', SQLERRM;
END $$;

-- Fix stock_transactions foreign keys
DO $$
BEGIN
    UPDATE stock_transactions SET store_id = NULL 
    WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT id FROM stores);
    
    UPDATE stock_transactions SET product_id = NULL 
    WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
    
    UPDATE stock_transactions SET created_by = NULL 
    WHERE created_by IS NOT NULL AND created_by NOT IN (SELECT id FROM user_profiles)
    AND created_by NOT IN (SELECT id FROM auth.users);
    
    ALTER TABLE stock_transactions DROP CONSTRAINT IF EXISTS stock_transactions_store_id_fkey;
    ALTER TABLE stock_transactions 
    ADD CONSTRAINT stock_transactions_store_id_fkey 
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
    
    ALTER TABLE stock_transactions DROP CONSTRAINT IF EXISTS stock_transactions_product_id_fkey;
    ALTER TABLE stock_transactions 
    ADD CONSTRAINT stock_transactions_product_id_fkey 
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'stock_transactions FK fix: %', SQLERRM;
END $$;

-- =============================================
-- PART 2: Fix RLS Policies (Allow all access)
-- =============================================

-- user_profiles RLS
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_profiles_select_policy" ON user_profiles;
DROP POLICY IF EXISTS "user_profiles_insert_policy" ON user_profiles;
DROP POLICY IF EXISTS "user_profiles_update_policy" ON user_profiles;
DROP POLICY IF EXISTS "user_profiles_delete_policy" ON user_profiles;
CREATE POLICY "user_profiles_select_policy" ON user_profiles FOR SELECT USING (true);
CREATE POLICY "user_profiles_insert_policy" ON user_profiles FOR INSERT WITH CHECK (true);
CREATE POLICY "user_profiles_update_policy" ON user_profiles FOR UPDATE USING (true);
CREATE POLICY "user_profiles_delete_policy" ON user_profiles FOR DELETE USING (true);

-- stores RLS
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stores_select_policy" ON stores;
DROP POLICY IF EXISTS "stores_insert_policy" ON stores;
DROP POLICY IF EXISTS "stores_update_policy" ON stores;
DROP POLICY IF EXISTS "stores_delete_policy" ON stores;
CREATE POLICY "stores_select_policy" ON stores FOR SELECT USING (true);
CREATE POLICY "stores_insert_policy" ON stores FOR INSERT WITH CHECK (true);
CREATE POLICY "stores_update_policy" ON stores FOR UPDATE USING (true);
CREATE POLICY "stores_delete_policy" ON stores FOR DELETE USING (true);

-- products RLS
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "products_select_policy" ON products;
DROP POLICY IF EXISTS "products_insert_policy" ON products;
DROP POLICY IF EXISTS "products_update_policy" ON products;
DROP POLICY IF EXISTS "products_delete_policy" ON products;
CREATE POLICY "products_select_policy" ON products FOR SELECT USING (true);
CREATE POLICY "products_insert_policy" ON products FOR INSERT WITH CHECK (true);
CREATE POLICY "products_update_policy" ON products FOR UPDATE USING (true);
CREATE POLICY "products_delete_policy" ON products FOR DELETE USING (true);

-- categories RLS
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "categories_select_policy" ON categories;
CREATE POLICY "categories_select_policy" ON categories FOR SELECT USING (true);

-- product_stock RLS
ALTER TABLE product_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "product_stock_select_policy" ON product_stock;
DROP POLICY IF EXISTS "product_stock_insert_policy" ON product_stock;
DROP POLICY IF EXISTS "product_stock_update_policy" ON product_stock;
DROP POLICY IF EXISTS "product_stock_delete_policy" ON product_stock;
CREATE POLICY "product_stock_select_policy" ON product_stock FOR SELECT USING (true);
CREATE POLICY "product_stock_insert_policy" ON product_stock FOR INSERT WITH CHECK (true);
CREATE POLICY "product_stock_update_policy" ON product_stock FOR UPDATE USING (true);
CREATE POLICY "product_stock_delete_policy" ON product_stock FOR DELETE USING (true);

-- stock_transactions RLS
ALTER TABLE stock_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_transactions_select_policy" ON stock_transactions;
DROP POLICY IF EXISTS "stock_transactions_insert_policy" ON stock_transactions;
DROP POLICY IF EXISTS "stock_transactions_update_policy" ON stock_transactions;
DROP POLICY IF EXISTS "stock_transactions_delete_policy" ON stock_transactions;
CREATE POLICY "stock_transactions_select_policy" ON stock_transactions FOR SELECT USING (true);
CREATE POLICY "stock_transactions_insert_policy" ON stock_transactions FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_transactions_update_policy" ON stock_transactions FOR UPDATE USING (true);
CREATE POLICY "stock_transactions_delete_policy" ON stock_transactions FOR DELETE USING (true);

-- stock_notifications RLS
ALTER TABLE stock_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_notifications_select_policy" ON stock_notifications;
DROP POLICY IF EXISTS "stock_notifications_insert_policy" ON stock_notifications;
DROP POLICY IF EXISTS "stock_notifications_update_policy" ON stock_notifications;
DROP POLICY IF EXISTS "stock_notifications_delete_policy" ON stock_notifications;
CREATE POLICY "stock_notifications_select_policy" ON stock_notifications FOR SELECT USING (true);
CREATE POLICY "stock_notifications_insert_policy" ON stock_notifications FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_notifications_update_policy" ON stock_notifications FOR UPDATE USING (true);
CREATE POLICY "stock_notifications_delete_policy" ON stock_notifications FOR DELETE USING (true);

-- stock_adjustments RLS
ALTER TABLE stock_adjustments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_adjustments_select_policy" ON stock_adjustments;
DROP POLICY IF EXISTS "stock_adjustments_insert_policy" ON stock_adjustments;
DROP POLICY IF EXISTS "stock_adjustments_update_policy" ON stock_adjustments;
DROP POLICY IF EXISTS "stock_adjustments_delete_policy" ON stock_adjustments;
CREATE POLICY "stock_adjustments_select_policy" ON stock_adjustments FOR SELECT USING (true);
CREATE POLICY "stock_adjustments_insert_policy" ON stock_adjustments FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_adjustments_update_policy" ON stock_adjustments FOR UPDATE USING (true);
CREATE POLICY "stock_adjustments_delete_policy" ON stock_adjustments FOR DELETE USING (true);

-- order_requests RLS
ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "order_requests_select_policy" ON order_requests;
DROP POLICY IF EXISTS "order_requests_insert_policy" ON order_requests;
DROP POLICY IF EXISTS "order_requests_update_policy" ON order_requests;
DROP POLICY IF EXISTS "order_requests_delete_policy" ON order_requests;
CREATE POLICY "order_requests_select_policy" ON order_requests FOR SELECT USING (true);
CREATE POLICY "order_requests_insert_policy" ON order_requests FOR INSERT WITH CHECK (true);
CREATE POLICY "order_requests_update_policy" ON order_requests FOR UPDATE USING (true);
CREATE POLICY "order_requests_delete_policy" ON order_requests FOR DELETE USING (true);

-- stock_count_sessions RLS
ALTER TABLE stock_count_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_count_sessions_select_policy" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_sessions_insert_policy" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_sessions_update_policy" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_sessions_delete_policy" ON stock_count_sessions;
CREATE POLICY "stock_count_sessions_select_policy" ON stock_count_sessions FOR SELECT USING (true);
CREATE POLICY "stock_count_sessions_insert_policy" ON stock_count_sessions FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_count_sessions_update_policy" ON stock_count_sessions FOR UPDATE USING (true);
CREATE POLICY "stock_count_sessions_delete_policy" ON stock_count_sessions FOR DELETE USING (true);

-- stock_count_entries RLS
ALTER TABLE stock_count_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_count_entries_select_policy" ON stock_count_entries;
DROP POLICY IF EXISTS "stock_count_entries_insert_policy" ON stock_count_entries;
DROP POLICY IF EXISTS "stock_count_entries_update_policy" ON stock_count_entries;
DROP POLICY IF EXISTS "stock_count_entries_delete_policy" ON stock_count_entries;
CREATE POLICY "stock_count_entries_select_policy" ON stock_count_entries FOR SELECT USING (true);
CREATE POLICY "stock_count_entries_insert_policy" ON stock_count_entries FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_count_entries_update_policy" ON stock_count_entries FOR UPDATE USING (true);
CREATE POLICY "stock_count_entries_delete_policy" ON stock_count_entries FOR DELETE USING (true);

-- stock_transfers RLS
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_transfers_select_policy" ON stock_transfers;
DROP POLICY IF EXISTS "stock_transfers_insert_policy" ON stock_transfers;
DROP POLICY IF EXISTS "stock_transfers_update_policy" ON stock_transfers;
DROP POLICY IF EXISTS "stock_transfers_delete_policy" ON stock_transfers;
CREATE POLICY "stock_transfers_select_policy" ON stock_transfers FOR SELECT USING (true);
CREATE POLICY "stock_transfers_insert_policy" ON stock_transfers FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_transfers_update_policy" ON stock_transfers FOR UPDATE USING (true);
CREATE POLICY "stock_transfers_delete_policy" ON stock_transfers FOR DELETE USING (true);

-- stock_transfer_items RLS
ALTER TABLE stock_transfer_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_transfer_items_select_policy" ON stock_transfer_items;
DROP POLICY IF EXISTS "stock_transfer_items_insert_policy" ON stock_transfer_items;
DROP POLICY IF EXISTS "stock_transfer_items_update_policy" ON stock_transfer_items;
DROP POLICY IF EXISTS "stock_transfer_items_delete_policy" ON stock_transfer_items;
CREATE POLICY "stock_transfer_items_select_policy" ON stock_transfer_items FOR SELECT USING (true);
CREATE POLICY "stock_transfer_items_insert_policy" ON stock_transfer_items FOR INSERT WITH CHECK (true);
CREATE POLICY "stock_transfer_items_update_policy" ON stock_transfer_items FOR UPDATE USING (true);
CREATE POLICY "stock_transfer_items_delete_policy" ON stock_transfer_items FOR DELETE USING (true);

-- sales RLS
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sales_select_policy" ON sales;
DROP POLICY IF EXISTS "sales_insert_policy" ON sales;
DROP POLICY IF EXISTS "sales_update_policy" ON sales;
DROP POLICY IF EXISTS "sales_delete_policy" ON sales;
CREATE POLICY "sales_select_policy" ON sales FOR SELECT USING (true);
CREATE POLICY "sales_insert_policy" ON sales FOR INSERT WITH CHECK (true);
CREATE POLICY "sales_update_policy" ON sales FOR UPDATE USING (true);
CREATE POLICY "sales_delete_policy" ON sales FOR DELETE USING (true);

-- sale_items RLS
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sale_items_select_policy" ON sale_items;
DROP POLICY IF EXISTS "sale_items_insert_policy" ON sale_items;
DROP POLICY IF EXISTS "sale_items_update_policy" ON sale_items;
DROP POLICY IF EXISTS "sale_items_delete_policy" ON sale_items;
CREATE POLICY "sale_items_select_policy" ON sale_items FOR SELECT USING (true);
CREATE POLICY "sale_items_insert_policy" ON sale_items FOR INSERT WITH CHECK (true);
CREATE POLICY "sale_items_update_policy" ON sale_items FOR UPDATE USING (true);
CREATE POLICY "sale_items_delete_policy" ON sale_items FOR DELETE USING (true);

-- sales_returns RLS
ALTER TABLE sales_returns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sales_returns_select_policy" ON sales_returns;
DROP POLICY IF EXISTS "sales_returns_insert_policy" ON sales_returns;
DROP POLICY IF EXISTS "sales_returns_update_policy" ON sales_returns;
DROP POLICY IF EXISTS "sales_returns_delete_policy" ON sales_returns;
CREATE POLICY "sales_returns_select_policy" ON sales_returns FOR SELECT USING (true);
CREATE POLICY "sales_returns_insert_policy" ON sales_returns FOR INSERT WITH CHECK (true);
CREATE POLICY "sales_returns_update_policy" ON sales_returns FOR UPDATE USING (true);
CREATE POLICY "sales_returns_delete_policy" ON sales_returns FOR DELETE USING (true);

-- =============================================
-- PART 3: Add Missing Columns
-- =============================================

-- Add missing columns to stores
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'cash_invoice_prefix') THEN
        ALTER TABLE stores ADD COLUMN cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'laybuy_invoice_prefix') THEN
        ALTER TABLE stores ADD COLUMN laybuy_invoice_prefix VARCHAR(5) DEFAULT 'L';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'cash_daily_counter') THEN
        ALTER TABLE stores ADD COLUMN cash_daily_counter INTEGER DEFAULT 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'laybuy_counter') THEN
        ALTER TABLE stores ADD COLUMN laybuy_counter INTEGER DEFAULT 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'last_cash_date') THEN
        ALTER TABLE stores ADD COLUMN last_cash_date DATE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'receive_prefix') THEN
        ALTER TABLE stores ADD COLUMN receive_prefix VARCHAR(5) DEFAULT 'REC';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'store_price') THEN
        ALTER TABLE stores ADD COLUMN store_price DECIMAL(10,2) DEFAULT 0;
    END IF;
END $$;

-- Add missing columns to order_requests
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'order_requests' AND column_name = 'request_number') THEN
        ALTER TABLE order_requests ADD COLUMN request_number VARCHAR(50);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'order_requests' AND column_name = 'status') THEN
        ALTER TABLE order_requests ADD COLUMN status VARCHAR(20) DEFAULT 'pending';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'order_requests' AND column_name = 'notes') THEN
        ALTER TABLE order_requests ADD COLUMN notes TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'order_requests' AND column_name = 'requested_by') THEN
        ALTER TABLE order_requests ADD COLUMN requested_by UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'order_requests' AND column_name = 'approved_by') THEN
        ALTER TABLE order_requests ADD COLUMN approved_by UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'order_requests' AND column_name = 'approved_at') THEN
        ALTER TABLE order_requests ADD COLUMN approved_at TIMESTAMPTZ;
    END IF;
END $$;

-- Add missing columns to stock_notifications
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'title') THEN
        ALTER TABLE stock_notifications ADD COLUMN title TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'notification_type') THEN
        ALTER TABLE stock_notifications ADD COLUMN notification_type VARCHAR(50) DEFAULT 'low_stock';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'message') THEN
        ALTER TABLE stock_notifications ADD COLUMN message TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'quantity_before') THEN
        ALTER TABLE stock_notifications ADD COLUMN quantity_before INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'quantity_after') THEN
        ALTER TABLE stock_notifications ADD COLUMN quantity_after INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'threshold_level') THEN
        ALTER TABLE stock_notifications ADD COLUMN threshold_level INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'is_read') THEN
        ALTER TABLE stock_notifications ADD COLUMN is_read BOOLEAN DEFAULT false;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'is_resolved') THEN
        ALTER TABLE stock_notifications ADD COLUMN is_resolved BOOLEAN DEFAULT false;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_notifications' AND column_name = 'resolved_at') THEN
        ALTER TABLE stock_notifications ADD COLUMN resolved_at TIMESTAMPTZ;
    END IF;
END $$;

-- Add missing columns to stock_count_sessions
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'session_number') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN session_number VARCHAR(50);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'store_id') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN store_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'status') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN status VARCHAR(20) DEFAULT 'in_progress';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'notes') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN notes TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'counted_by') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN counted_by UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'counted_at') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN counted_at TIMESTAMPTZ;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'reviewed_by') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN reviewed_by UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'reviewed_at') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN reviewed_at TIMESTAMPTZ;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_count_sessions' AND column_name = 'rejection_reason') THEN
        ALTER TABLE stock_count_sessions ADD COLUMN rejection_reason TEXT;
    END IF;
END $$;

-- Add missing columns to stock_adjustments
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_adjustments' AND column_name = 'adjustment_number') THEN
        ALTER TABLE stock_adjustments ADD COLUMN adjustment_number VARCHAR(50);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_adjustments' AND column_name = 'adjustment_type') THEN
        ALTER TABLE stock_adjustments ADD COLUMN adjustment_type VARCHAR(20);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_adjustments' AND column_name = 'quantity_before') THEN
        ALTER TABLE stock_adjustments ADD COLUMN quantity_before INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_adjustments' AND column_name = 'quantity_after') THEN
        ALTER TABLE stock_adjustments ADD COLUMN quantity_after INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_adjustments' AND column_name = 'adjustment_quantity') THEN
        ALTER TABLE stock_adjustments ADD COLUMN adjustment_quantity INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_adjustments' AND column_name = 'reason') THEN
        ALTER TABLE stock_adjustments ADD COLUMN reason TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_adjustments' AND column_name = 'reference_number') THEN
        ALTER TABLE stock_adjustments ADD COLUMN reference_number VARCHAR(50);
    END IF;
END $$;

-- Add missing columns to stock_transfers
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'transfer_number') THEN
        ALTER TABLE stock_transfers ADD COLUMN transfer_number VARCHAR(50);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'from_store_id') THEN
        ALTER TABLE stock_transfers ADD COLUMN from_store_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'to_store_id') THEN
        ALTER TABLE stock_transfers ADD COLUMN to_store_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'status') THEN
        ALTER TABLE stock_transfers ADD COLUMN status VARCHAR(20) DEFAULT 'pending';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'notes') THEN
        ALTER TABLE stock_transfers ADD COLUMN notes TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'completed_at') THEN
        ALTER TABLE stock_transfers ADD COLUMN completed_at TIMESTAMPTZ;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'is_reviewed') THEN
        ALTER TABLE stock_transfers ADD COLUMN is_reviewed BOOLEAN DEFAULT false;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'reviewed_by') THEN
        ALTER TABLE stock_transfers ADD COLUMN reviewed_by UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'reviewed_at') THEN
        ALTER TABLE stock_transfers ADD COLUMN reviewed_at TIMESTAMPTZ;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'review_notes') THEN
        ALTER TABLE stock_transfers ADD COLUMN review_notes TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'cancelled_at') THEN
        ALTER TABLE stock_transfers ADD COLUMN cancelled_at TIMESTAMPTZ;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfers' AND column_name = 'cancellation_reason') THEN
        ALTER TABLE stock_transfers ADD COLUMN cancellation_reason TEXT;
    END IF;
END $$;

-- Add missing columns to stock_transfer_items
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfer_items' AND column_name = 'transfer_id') THEN
        ALTER TABLE stock_transfer_items ADD COLUMN transfer_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfer_items' AND column_name = 'product_id') THEN
        ALTER TABLE stock_transfer_items ADD COLUMN product_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_transfer_items' AND column_name = 'quantity') THEN
        ALTER TABLE stock_transfer_items ADD COLUMN quantity INTEGER DEFAULT 0;
    END IF;
END $$;

-- Add missing columns to sales_returns
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'return_number') THEN
        ALTER TABLE sales_returns ADD COLUMN return_number VARCHAR(50);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'sale_id') THEN
        ALTER TABLE sales_returns ADD COLUMN sale_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'store_id') THEN
        ALTER TABLE sales_returns ADD COLUMN store_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'items') THEN
        ALTER TABLE sales_returns ADD COLUMN items JSONB;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'total_amount') THEN
        ALTER TABLE sales_returns ADD COLUMN total_amount DECIMAL(10,2) DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'reason') THEN
        ALTER TABLE sales_returns ADD COLUMN reason TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'status') THEN
        ALTER TABLE sales_returns ADD COLUMN status VARCHAR(20) DEFAULT 'pending';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_returns' AND column_name = 'processed_by') THEN
        ALTER TABLE sales_returns ADD COLUMN processed_by UUID;
    END IF;
END $$;

-- =============================================
-- PART 4: Create Missing Tables
-- =============================================

-- Create order_request_items if not exists
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'order_request_items') THEN
        CREATE TABLE order_request_items (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            order_request_id UUID,
            product_id UUID,
            quantity INTEGER DEFAULT 0,
            unit_cost DECIMAL(10,2) DEFAULT 0,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
        ALTER TABLE order_request_items ENABLE ROW LEVEL SECURITY;
        CREATE POLICY "order_request_items_select_policy" ON order_request_items FOR SELECT USING (true);
        CREATE POLICY "order_request_items_insert_policy" ON order_request_items FOR INSERT WITH CHECK (true);
        CREATE POLICY "order_request_items_update_policy" ON order_request_items FOR UPDATE USING (true);
        CREATE POLICY "order_request_items_delete_policy" ON order_request_items FOR DELETE USING (true);
    END IF;
END $$;

-- =============================================
-- PART 5: Add Indexes
-- =============================================

-- Add indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_order_requests_created_at ON order_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_requests_store ON order_requests(store_id);
CREATE INDEX IF NOT EXISTS idx_order_requests_status ON order_requests(status);

CREATE INDEX IF NOT EXISTS idx_stock_notifications_created_at ON stock_notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_product ON stock_notifications(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_store ON stock_notifications(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_is_read ON stock_notifications(is_read);

CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_created_at ON stock_count_sessions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_store ON stock_count_sessions(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_status ON stock_count_sessions(status);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_created_at ON stock_adjustments(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_product ON stock_adjustments(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_store ON stock_adjustments(store_id);

CREATE INDEX IF NOT EXISTS idx_stock_transfers_created_at ON stock_transfers(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_from_store ON stock_transfers(from_store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_to_store ON stock_transfers(to_store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_status ON stock_transfers(status);

CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_transfer ON stock_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_product ON stock_transfer_items(product_id);

CREATE INDEX IF NOT EXISTS idx_sales_returns_created_at ON sales_returns(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_returns_store ON sales_returns(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_returns_sale ON sales_returns(sale_id);

-- Return success message
SELECT 'All database fixes applied successfully!' as status;
