-- =============================================
-- ADD MISSING COLUMNS & FIX RLS FOR DATA IMPORT
-- Run this AFTER importing old database backup
-- =============================================

-- IMPORTANT: Run this BEFORE importing if possible, or AFTER if you get errors

-- =============================================
-- 1. CREATE get_table_statistics FUNCTION
-- =============================================

CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE(table_name TEXT, row_count BIGINT) AS $$
BEGIN
RETURN QUERY   
SELECT
t.table_name::TEXT,
c.reltuples::BIGINT as row_count
FROM information_schema.tables t
JOIN pg_class c ON c.relname = t.table_name
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE t.table_schema = 'public'
AND t.table_type = 'BASE TABLE'
ORDER BY t.table_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_table_statistics() TO authenticated;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO anon;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO service_role;

-- =============================================
-- 2. ADD MISSING COLUMNS
-- =============================================

-- Sales: Add missing columns
ALTER TABLE sales ADD COLUMN IF NOT EXISTS date DATE DEFAULT CURRENT_DATE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_date DATE;

-- Products: Add stock_quantity (old DB had this column directly in products)
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;

-- Products: Add category_id
ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id UUID;

-- Products: Add min_stock_level
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock_level INTEGER DEFAULT 0;

-- Customers: Add missing columns and fix check constraint
ALTER TABLE customers ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS work_address TEXT;

-- Relax customer_type check constraint to accept more values
DROP TRIGGER IF EXISTS customers_customer_type_check ON customers;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_customer_type_check;
ALTER TABLE customers ADD CONSTRAINT customers_customer_type_check
    CHECK (customer_type IS NULL OR customer_type IN ('retail', 'wholesale', 'vip', 'installment', 'cash', 'normal'));

-- Suppliers: Add missing columns
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS tax_number VARCHAR(50);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS contact_title VARCHAR(50);

-- User Roles: Add missing columns
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS last_cash_date DATE;
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS email VARCHAR(100);

-- User Profiles: Add missing columns
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS email VARCHAR(100);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- Expense Categories: Add missing columns
ALTER TABLE expense_categories ADD COLUMN IF NOT EXISTS name VARCHAR(200);

-- Purchase Orders: Add missing columns
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS store_name VARCHAR(200);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(200);

-- Stock Transactions: Add missing columns
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS new_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS previous_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS total_cost DECIMAL(12,2);

-- Stock Count Sessions: Add missing columns
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Stock Count Entries: Add missing columns
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_notes TEXT;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS is_counted BOOLEAN DEFAULT false;

-- Tax Rates: Add missing columns
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS name_ar VARCHAR(100);
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS is_inclusive BOOLEAN DEFAULT false;

-- Stores: Add missing prefix columns
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(10);
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(10);

-- =============================================
-- 3. FIX RLS FOR DATA IMPORT
-- =============================================

-- Temporarily disable RLS on tables that are blocking import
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
ALTER TABLE suppliers DISABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles DISABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories DISABLE ROW LEVEL SECURITY;
ALTER TABLE sales DISABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE products DISABLE ROW LEVEL SECURITY;
ALTER TABLE customers DISABLE ROW LEVEL SECURITY;
ALTER TABLE stores DISABLE ROW LEVEL SECURITY;
ALTER TABLE categories DISABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transactions DISABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_sessions DISABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_entries DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_delivery_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE order_request_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles DISABLE ROW LEVEL SECURITY;
ALTER TABLE tax_rates DISABLE ROW LEVEL SECURITY;

-- =============================================
-- 4. HANDLE DUPLICATE KEYS AND CONSTRAINTS
-- =============================================

-- Drop FK constraint that blocks purchase_orders import (suppliers may not exist yet)
ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_supplier_id_fkey;

-- If you get duplicate key errors on stores/categories, truncate them first:
-- TRUNCATE stores CASCADE;
-- TRUNCATE categories CASCADE;

-- =============================================
-- 5. FIX UUID COLUMNS WITH INTEGER VALUES
-- =============================================

-- If you get "invalid input syntax for type uuid" errors,
-- it means the old DB used integers instead of UUIDs.
-- Run this to convert them (example for product_stock):

/*
-- Example: Convert integer store_id to UUID
-- This assumes there's a stores table with integer IDs
UPDATE product_stock
SET store_id = (SELECT id FROM stores WHERE id::TEXT = store_id::TEXT)
WHERE store_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
*/

-- =============================================
-- 5. RE-ENABLE RLS AFTER IMPORT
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
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_delivery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_rates ENABLE ROW LEVEL SECURITY;

-- =============================================
-- 6. FIX PAYMENT_METHODS CODE ISSUE
-- =============================================

-- If payment_methods has NULL codes, update them:
UPDATE payment_methods SET code = 'UNKNOWN' WHERE code IS NULL;

-- =============================================
-- VERIFY
-- =============================================

SELECT 'Missing columns added and RLS adjusted!' AS status;