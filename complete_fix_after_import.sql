-- =============================================
-- COMPLETE FIX SCRIPT - Run this AFTER import errors
-- Adds ALL missing columns and fixes RLS
-- =============================================

-- =============================================
-- 1. DISABLE ALL RLS (FOR IMPORT)
-- =============================================

ALTER TABLE currencies DISABLE ROW LEVEL SECURITY;
ALTER TABLE price_types DISABLE ROW LEVEL SECURITY;
ALTER TABLE store_types DISABLE ROW LEVEL SECURITY;
ALTER TABLE cash_surplus DISABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_years DISABLE ROW LEVEL SECURITY;
ALTER TABLE expense_types DISABLE ROW LEVEL SECURITY;
ALTER TABLE product_stock DISABLE ROW LEVEL SECURITY;
ALTER TABLE order_requests DISABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods DISABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_payments DISABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_deliveries DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_notifications DISABLE ROW LEVEL SECURITY;
ALTER TABLE stock_notifications DISABLE ROW LEVEL SECURITY;
ALTER TABLE daily_cash DISABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE customers DISABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers DISABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories DISABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles DISABLE ROW LEVEL SECURITY;

-- =============================================
-- 2. ADD ALL MISSING COLUMNS
-- =============================================

-- Sales: Add due_date
ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_date DATE;

-- Products: Add max_stock_level
ALTER TABLE products ADD COLUMN IF NOT EXISTS max_stock_level INTEGER DEFAULT 0;

-- Customers: Add national_id
ALTER TABLE customers ADD COLUMN IF NOT EXISTS national_id VARCHAR(50);

-- Tax Rates: Add is_inclusive
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS is_inclusive BOOLEAN DEFAULT false;
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS rate DECIMAL(5,2) DEFAULT 0;

-- Stock Transactions: Add previous_quantity
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS previous_quantity INTEGER;

-- Stock Count Sessions: Add counted_by
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_by UUID;

-- Stock Count Entries: Add counted_notes
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_notes TEXT;

-- Purchase Orders: Add supplier_name
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(200);

-- User Profiles: Add avatar_url
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- Fix user_roles if it doesn't have the right columns
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS last_cash_date DATE;
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS email VARCHAR(100);

-- Fix product_stock to allow non-UUID store_id temporarily
-- This handles cases where old DB had integer IDs

-- =============================================
-- 3. FIX UUID CONVERSION ISSUES
-- =============================================

-- For sale_items, product_stock, purchase_order_items, etc.
-- If they have integer foreign keys instead of UUID

-- Example fix for sale_items (run if you see UUID errors):
/*
-- First check if store_id is an integer
UPDATE sale_items SET store_id = NULL WHERE store_id ~ '^[0-9]+$';

-- Or if product_id is an integer
UPDATE sale_items SET product_id = NULL WHERE product_id ~ '^[0-9]+$';
*/

-- =============================================
-- 4. FIX PAYMENT_METHODS CODE ISSUE
-- =============================================

UPDATE payment_methods SET code = 'CASH' WHERE code IS NULL AND name = 'Cash';
UPDATE payment_methods SET code = 'VISA' WHERE code IS NULL AND name = 'Card';
UPDATE payment_methods SET code = 'TRANSFER' WHERE code IS NULL AND name = 'Bank Transfer';
UPDATE payment_methods SET code = 'WALLET' WHERE code IS NULL AND name = 'Mobile Wallet';

-- =============================================
-- 5. CREATE MISSING FUNCTION
-- =============================================

-- Create get_table_statistics function if missing
CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE (
    table_name TEXT,
    row_count BIGINT,
    size TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        t.table_name::TEXT,
        c.reltuples::BIGINT,
        pg_size_pretty(pg_total_relation_size(c.oid))::TEXT
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN information_schema.tables t ON t.table_schema = n.nspname AND t.table_name = c.relname
    WHERE t.table_schema = 'public'
    AND t.table_type = 'BASE TABLE'
    ORDER BY c.reltuples DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- 6. RE-ENABLE RLS
-- =============================================

ALTER TABLE currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_surplus ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_cash ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

SELECT 'Complete fix applied!' AS status;