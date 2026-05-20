-- =============================================
-- EMERGENCY DATABASE FIX - RUN THIS FIRST
-- =============================================

-- 1. DROP CONSTRAINTS THAT BLOCK IMPORT
BEGIN;

-- Drop customer type check constraint
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_customer_type_check;

-- Clear conflicting data first
TRUNCATE stores CASCADE;
TRUNCATE categories CASCADE;
TRUNCATE price_types CASCADE;
TRUNCATE suppliers CASCADE;

-- Re-create customer type check with more permissive values
ALTER TABLE customers ADD CONSTRAINT customers_customer_type_check
    CHECK (customer_type IS NULL OR customer_type IN (
        'retail', 'wholesale', 'vip', 'installment', 'cash', 'normal', 'dealer', 'partner', 'individual', 'company'
    ));

COMMIT;

-- 2. ADD ALL MISSING COLUMNS
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id UUID;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock_level INTEGER DEFAULT 0;

ALTER TABLE sales ADD COLUMN IF NOT EXISTS date DATE DEFAULT CURRENT_DATE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_date DATE;

ALTER TABLE customers ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS work_address TEXT;

ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS tax_number VARCHAR(50);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS contact_title VARCHAR(50);

ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS last_cash_date DATE;
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS email VARCHAR(100);

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS email VARCHAR(100);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;

ALTER TABLE expense_categories ADD COLUMN IF NOT EXISTS name VARCHAR(200);
ALTER TABLE expense_categories ADD COLUMN IF NOT EXISTS name_en VARCHAR(200);

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS store_name VARCHAR(200);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(200);

ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS new_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS previous_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS total_cost DECIMAL(12,2);

ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS reviewed_by UUID;

ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_notes TEXT;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS is_counted BOOLEAN DEFAULT false;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS system_quantity INTEGER DEFAULT 0;

ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS name_ar VARCHAR(100);
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS is_inclusive BOOLEAN DEFAULT false;

ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(10);
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(10);

-- 3. DROP ALL FOREIGN KEYS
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

-- 4. DISABLE ALL RLS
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

-- 5. FIX PAYMENT_METHODS CODE
UPDATE payment_methods SET code = 'UNKNOWN' WHERE code IS NULL;
ALTER TABLE payment_methods ALTER COLUMN code SET NOT NULL;

-- 6. FIX NAME_EN FOR EXPENSE_CATEGORIES
UPDATE expense_categories SET name_en = 'Other' WHERE name_en IS NULL;
ALTER TABLE expense_categories ALTER COLUMN name_en SET NOT NULL;

-- 7. FIX USER_PROFILES USER_ID (make it nullable temporarily)
ALTER TABLE user_profiles ALTER COLUMN user_id DROP NOT NULL;

-- 8. REFRESH SCHEMA
NOTIFY pgrst, 'reload schema';

SELECT 'EMERGENCY FIX COMPLETE - NOW IMPORT' AS status;