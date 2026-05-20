-- =============================================
-- COMPLETE FIX FOR DATABASE IMPORT
-- Run this BEFORE importing old database backup
-- =============================================

-- =============================================
-- 1. CREATE get_table_statistics FUNCTION
-- =============================================

CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE(table_name TEXT, row_count BIGINT) AS $$
BEGIN
RETURN QUERY
SELECT t.table_name::TEXT, c.reltuples::BIGINT as row_count
FROM information_schema.tables t
JOIN pg_class c ON c.relname = t.table_name
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
ORDER BY t.table_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_table_statistics() TO authenticated;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO anon;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO service_role;

-- =============================================
-- 2. ADD ALL MISSING COLUMNS
-- =============================================

-- Products
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id UUID;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock_level INTEGER DEFAULT 0;

-- Sales
ALTER TABLE sales ADD COLUMN IF NOT EXISTS date DATE DEFAULT CURRENT_DATE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_date DATE;

-- Customers
ALTER TABLE customers ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS work_address TEXT;

-- Suppliers
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS tax_number VARCHAR(50);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS contact_title VARCHAR(50);

-- User Roles
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS last_cash_date DATE;
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS email VARCHAR(100);

-- User Profiles
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS email VARCHAR(100);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- Expense Categories
ALTER TABLE expense_categories ADD COLUMN IF NOT EXISTS name VARCHAR(200);

-- Purchase Orders
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS store_name VARCHAR(200);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(200);

-- Stock Transactions
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS new_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS previous_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS total_cost DECIMAL(12,2);

-- Stock Count Sessions
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP WITH TIME ZONE;

-- Stock Count Entries
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_notes TEXT;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS is_counted BOOLEAN DEFAULT false;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS notes TEXT;

-- Tax Rates
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS name_ar VARCHAR(100);
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS is_inclusive BOOLEAN DEFAULT false;

-- Stores
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(10);
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(10);

-- =============================================
-- 3. FIX CUSTOMER TYPE CONSTRAINT
-- =============================================

ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_customer_type_check;
ALTER TABLE customers ADD CONSTRAINT customers_customer_type_check
    CHECK (customer_type IS NULL OR customer_type IN ('retail', 'wholesale', 'vip', 'installment', 'cash', 'normal', 'dealer', 'partner'));

-- =============================================
-- 4. DROP ALL FOREIGN KEY CONSTRAINTS
-- =============================================

-- Drop FK constraints that might block import
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_store_id_fkey;
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_customer_id_fkey;
ALTER TABLE sale_items DROP CONSTRAINT IF EXISTS sale_items_sale_id_fkey;
ALTER TABLE sale_items DROP CONSTRAINT IF EXISTS sale_items_product_id_fkey;
ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_supplier_id_fkey;
ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_store_id_fkey;
ALTER TABLE purchase_order_items DROP CONSTRAINT IF EXISTS purchase_order_items_purchase_order_id_fkey;
ALTER TABLE purchase_order_items DROP CONSTRAINT IF EXISTS purchase_order_items_product_id_fkey;
ALTER TABLE purchase_deliveries DROP CONSTRAINT IF EXISTS purchase_deliveries_purchase_order_id_fkey;
ALTER TABLE purchase_delivery_items DROP CONSTRAINT IF EXISTS purchase_delivery_items_purchase_delivery_id_fkey;
ALTER TABLE purchase_delivery_items DROP CONSTRAINT IF EXISTS purchase_delivery_items_product_id_fkey;
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS product_stock_product_id_fkey;
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS product_stock_store_id_fkey;
ALTER TABLE stock_transactions DROP CONSTRAINT IF EXISTS stock_transactions_product_id_fkey;
ALTER TABLE stock_transactions DROP CONSTRAINT IF EXISTS stock_transactions_store_id_fkey;
ALTER TABLE stock_count_entries DROP CONSTRAINT IF EXISTS stock_count_entries_session_id_fkey;
ALTER TABLE stock_count_entries DROP CONSTRAINT IF EXISTS stock_count_entries_product_id_fkey;
ALTER TABLE stock_count_sessions DROP CONSTRAINT IF EXISTS stock_count_sessions_store_id_fkey;
ALTER TABLE order_requests DROP CONSTRAINT IF EXISTS order_requests_store_id_fkey;
ALTER TABLE order_request_items DROP CONSTRAINT IF EXISTS order_request_items_order_request_id_fkey;
ALTER TABLE order_request_items DROP CONSTRAINT IF EXISTS order_request_items_product_id_fkey;
ALTER TABLE suppliers DROP CONSTRAINT IF EXISTS suppliers_store_id_fkey;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_store_id_fkey;
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_category_id_fkey;

-- =============================================
-- 5. DISABLE ALL RLS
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
ALTER TABLE installments DISABLE ROW LEVEL SECURITY;
ALTER TABLE installment_payments DISABLE ROW LEVEL SECURITY;
ALTER TABLE expenses DISABLE ROW LEVEL SECURITY;
ALTER TABLE cash_handovers DISABLE ROW LEVEL SECURITY;

-- =============================================
-- 6. FIX PAYMENT_METHODS
-- =============================================

UPDATE payment_methods SET code = 'UNKNOWN' WHERE code IS NULL;
ALTER TABLE payment_methods ALTER COLUMN code SET NOT NULL;

-- =============================================
-- 7. CLEAR CONFLICTING DATA (OPTIONAL)
-- =============================================

-- If you have duplicate key errors, uncomment these:
-- TRUNCATE stores CASCADE;
-- TRUNCATE categories CASCADE;

-- =============================================
-- 8. REFRESH SCHEMA
-- =============================================

NOTIFY pgrst, 'reload schema';

SELECT 'Complete fix applied! Proceed with import.' AS status;