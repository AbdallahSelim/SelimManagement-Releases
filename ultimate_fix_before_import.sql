-- =============================================
-- ULTIMATE FIX SCRIPT - Adds ALL missing columns
-- Run this BEFORE importing old backup
-- =============================================

-- =============================================
-- 1. DISABLE ALL RLS
-- =============================================

-- Disable RLS on all tables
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
ALTER TABLE user_roles DISABLE ROW LEVEL SECURITY;
ALTER TABLE products DISABLE ROW LEVEL SECURITY;
ALTER TABLE sales DISABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE categories DISABLE ROW LEVEL SECURITY;
ALTER TABLE stores DISABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transactions DISABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_sessions DISABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_entries DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_delivery_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE tax_rates DISABLE ROW LEVEL SECURITY;

-- =============================================
-- 2. PRODUCTS - Add ALL possible columns
-- =============================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock_level INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS max_stock_level INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_type VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS weight DECIMAL(10,2);
ALTER TABLE products ADD COLUMN IF NOT EXISTS dimensions VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS manufacturer VARCHAR(200);
ALTER TABLE products ADD COLUMN IF NOT EXISTS country_of_origin VARCHAR(100);

-- =============================================
-- 3. CUSTOMERS - Add ALL possible columns
-- =============================================

ALTER TABLE customers ADD COLUMN IF NOT EXISTS work_address TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS work_phone VARCHAR(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS gender VARCHAR(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS occupation VARCHAR(100);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS employer_name VARCHAR(200);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS salary DECIMAL(12,2);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS guarantor_name VARCHAR(200);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS guarantor_phone VARCHAR(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS guarantor_relation VARCHAR(50);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_code VARCHAR(50);

-- =============================================
-- 4. SUPPLIERS - Add ALL possible columns
-- =============================================

ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS company_name VARCHAR(200);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS vat_number VARCHAR(50);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(20);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS website VARCHAR(200);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS bank_account VARCHAR(50);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS bank_branch VARCHAR(100);

-- =============================================
-- 5. SALES - Add ALL possible columns
-- =============================================

ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS delivery_date DATE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS discount_reason TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS sales_person_id UUID;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS warehouse_id UUID;

-- =============================================
-- 6. SALE_ITEMS - Add ALL possible columns
-- =============================================

ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS unit VARCHAR(20);
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS batch_number VARCHAR(50);
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS discount_reason TEXT;

-- =============================================
-- 7. STOCK_TRANSACTIONS - Add ALL possible columns
-- =============================================

ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS previous_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS new_quantity INTEGER;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS reference_type VARCHAR(50);
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS reference_id UUID;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS batch_number VARCHAR(50);
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS cost_per_unit DECIMAL(12,2);
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS total_cost DECIMAL(12,2);

-- =============================================
-- 8. STOCK_COUNT_SESSIONS - Add ALL possible columns
-- =============================================

ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS counted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE stock_count_sessions ADD COLUMN IF NOT EXISTS adjustment_id UUID;

-- =============================================
-- 9. STOCK_COUNT_ENTRIES - Add ALL possible columns
-- =============================================

ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_notes TEXT;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS verified BOOLEAN DEFAULT false;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS verified_by UUID;

-- =============================================
-- 10. PURCHASE_ORDERS - Add ALL possible columns
-- =============================================

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(200);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS expected_delivery_date DATE;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS actual_delivery_date DATE;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS delivered_by VARCHAR(100);
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS received_by UUID;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;

-- =============================================
-- 11. PURCHASE_ORDER_ITEMS - Add ALL possible columns
-- =============================================

ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS batch_number VARCHAR(50);
ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS received_quantity INTEGER DEFAULT 0;
ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS rejected_quantity INTEGER DEFAULT 0;
ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS unit_cost DECIMAL(12,2);

-- =============================================
-- 12. USER_PROFILES - Add ALL possible columns
-- =============================================

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS hire_date DATE;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR(100);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS emergency_phone VARCHAR(20);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS department VARCHAR(100);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS position VARCHAR(100);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS salary DECIMAL(12,2);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS is_on_leave BOOLEAN DEFAULT false;

-- =============================================
-- 13. USER_ROLES - Add ALL possible columns
-- =============================================

ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS last_cash_date DATE;
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS email VARCHAR(100);
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false;

-- =============================================
-- 14. TAX_RATES - Add ALL possible columns
-- =============================================

ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS is_inclusive BOOLEAN DEFAULT false;
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS rate DECIMAL(5,2);
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS description TEXT;

-- =============================================
-- 15. PAYMENT_METHODS - Fix NULL codes
-- =============================================

UPDATE payment_methods SET code = COALESCE(code, 'CODE_' || id::TEXT) WHERE code IS NULL;

-- =============================================
-- 16. CREATE MISSING FUNCTIONS
-- =============================================

-- get_table_statistics
CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE (table_name TEXT, row_count BIGINT, size TEXT) AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.relname::TEXT,
        c.reltuples::BIGINT,
        pg_size_pretty(pg_total_relation_size(c.oid))::TEXT
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    ORDER BY c.reltuples DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- 17. RE-ENABLE RLS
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
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_delivery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_rates ENABLE ROW LEVEL SECURITY;

SELECT 'Ultimate fix applied successfully!' AS status;