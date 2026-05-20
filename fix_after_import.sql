-- =============================================
-- RE-ENABLE RLS AND CONSTRAINTS AFTER IMPORT
-- Run this AFTER importing old database backup
-- =============================================

-- =============================================
-- 1. RE-ENABLE RLS ON ALL TABLES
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

-- =============================================
-- 2. RE-CREATE DROPED FOREIGN KEYS
-- =============================================

-- Re-add foreign key for purchase_orders (if needed)
-- ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_supplier_id_fkey
--     FOREIGN KEY (supplier_id) REFERENCES suppliers(id);

-- =============================================
-- 3. REFRESH SCHEMA CACHE
-- =============================================

NOTIFY pgrst, 'reload schema';

SELECT 'RLS and constraints re-enabled! Import complete.' AS status;