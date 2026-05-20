-- =============================================
-- FIX: "permission denied for schema public"
-- Run this ENTIRE script in Supabase SQL Editor
-- =============================================

-- Step 1: Grant schema usage (THIS IS THE KEY FIX)
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;

-- Step 2: Grant table permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;

-- Step 3: Grant sequence permissions
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO anon;

-- Step 4: Grant function permissions
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Step 5: Set default privileges for FUTURE tables
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- Step 6: Ensure RLS policies allow authenticated users
-- SALES
ALTER TABLE IF EXISTS public.sales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sales_select" ON public.sales;
DROP POLICY IF EXISTS "sales_insert" ON public.sales;
DROP POLICY IF EXISTS "sales_update" ON public.sales;
DROP POLICY IF EXISTS "sales_delete" ON public.sales;
CREATE POLICY "sales_select" ON public.sales FOR SELECT TO authenticated USING (true);
CREATE POLICY "sales_insert" ON public.sales FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "sales_update" ON public.sales FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "sales_delete" ON public.sales FOR DELETE TO authenticated USING (true);

-- SALE_ITEMS
ALTER TABLE IF EXISTS public.sale_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sale_items_select" ON public.sale_items;
DROP POLICY IF EXISTS "sale_items_insert" ON public.sale_items;
DROP POLICY IF EXISTS "sale_items_update" ON public.sale_items;
DROP POLICY IF EXISTS "sale_items_delete" ON public.sale_items;
CREATE POLICY "sale_items_select" ON public.sale_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "sale_items_insert" ON public.sale_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "sale_items_update" ON public.sale_items FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "sale_items_delete" ON public.sale_items FOR DELETE TO authenticated USING (true);

-- PRODUCTS
ALTER TABLE IF EXISTS public.products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "products_select" ON public.products;
DROP POLICY IF EXISTS "products_insert" ON public.products;
DROP POLICY IF EXISTS "products_update" ON public.products;
DROP POLICY IF EXISTS "products_delete" ON public.products;
CREATE POLICY "products_select" ON public.products FOR SELECT TO authenticated USING (true);
CREATE POLICY "products_insert" ON public.products FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "products_update" ON public.products FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "products_delete" ON public.products FOR DELETE TO authenticated USING (true);

-- PRODUCT_STOCK
ALTER TABLE IF EXISTS public.product_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "product_stock_select" ON public.product_stock;
DROP POLICY IF EXISTS "product_stock_insert" ON public.product_stock;
DROP POLICY IF EXISTS "product_stock_update" ON public.product_stock;
DROP POLICY IF EXISTS "product_stock_delete" ON public.product_stock;
CREATE POLICY "product_stock_select" ON public.product_stock FOR SELECT TO authenticated USING (true);
CREATE POLICY "product_stock_insert" ON public.product_stock FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "product_stock_update" ON public.product_stock FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "product_stock_delete" ON public.product_stock FOR DELETE TO authenticated USING (true);

-- CUSTOMERS
ALTER TABLE IF EXISTS public.customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "customers_select" ON public.customers;
DROP POLICY IF EXISTS "customers_insert" ON public.customers;
DROP POLICY IF EXISTS "customers_update" ON public.customers;
DROP POLICY IF EXISTS "customers_delete" ON public.customers;
CREATE POLICY "customers_select" ON public.customers FOR SELECT TO authenticated USING (true);
CREATE POLICY "customers_insert" ON public.customers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "customers_update" ON public.customers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "customers_delete" ON public.customers FOR DELETE TO authenticated USING (true);

-- STORES
ALTER TABLE IF EXISTS public.stores ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stores_select" ON public.stores;
DROP POLICY IF EXISTS "stores_insert" ON public.stores;
DROP POLICY IF EXISTS "stores_update" ON public.stores;
DROP POLICY IF EXISTS "stores_delete" ON public.stores;
CREATE POLICY "stores_select" ON public.stores FOR SELECT TO authenticated USING (true);
CREATE POLICY "stores_insert" ON public.stores FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "stores_update" ON public.stores FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "stores_delete" ON public.stores FOR DELETE TO authenticated USING (true);

-- INSTALLMENTS
ALTER TABLE IF EXISTS public.installments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "installments_select" ON public.installments;
DROP POLICY IF EXISTS "installments_insert" ON public.installments;
DROP POLICY IF EXISTS "installments_update" ON public.installments;
DROP POLICY IF EXISTS "installments_delete" ON public.installments;
CREATE POLICY "installments_select" ON public.installments FOR SELECT TO authenticated USING (true);
CREATE POLICY "installments_insert" ON public.installments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "installments_update" ON public.installments FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "installments_delete" ON public.installments FOR DELETE TO authenticated USING (true);

-- CATEGORIES
ALTER TABLE IF EXISTS public.categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "categories_select" ON public.categories;
DROP POLICY IF EXISTS "categories_insert" ON public.categories;
DROP POLICY IF EXISTS "categories_update" ON public.categories;
DROP POLICY IF EXISTS "categories_delete" ON public.categories;
CREATE POLICY "categories_select" ON public.categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "categories_insert" ON public.categories FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "categories_update" ON public.categories FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "categories_delete" ON public.categories FOR DELETE TO authenticated USING (true);

-- USER_ROLES
ALTER TABLE IF EXISTS public.user_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_roles_select" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_insert" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_update" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_delete" ON public.user_roles;
CREATE POLICY "user_roles_select" ON public.user_roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "user_roles_insert" ON public.user_roles FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "user_roles_update" ON public.user_roles FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "user_roles_delete" ON public.user_roles FOR DELETE TO authenticated USING (true);

-- PRODUCT_PRICES
ALTER TABLE IF EXISTS public.product_prices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "product_prices_select" ON public.product_prices;
DROP POLICY IF EXISTS "product_prices_insert" ON public.product_prices;
DROP POLICY IF EXISTS "product_prices_update" ON public.product_prices;
CREATE POLICY "product_prices_select" ON public.product_prices FOR SELECT TO authenticated USING (true);
CREATE POLICY "product_prices_insert" ON public.product_prices FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "product_prices_update" ON public.product_prices FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- PURCHASES
ALTER TABLE IF EXISTS public.purchases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "purchases_select" ON public.purchases;
DROP POLICY IF EXISTS "purchases_insert" ON public.purchases;
DROP POLICY IF EXISTS "purchases_update" ON public.purchases;
CREATE POLICY "purchases_select" ON public.purchases FOR SELECT TO authenticated USING (true);
CREATE POLICY "purchases_insert" ON public.purchases FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "purchases_update" ON public.purchases FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- PURCHASE_ITEMS
ALTER TABLE IF EXISTS public.purchase_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "purchase_items_select" ON public.purchase_items;
DROP POLICY IF EXISTS "purchase_items_insert" ON public.purchase_items;
CREATE POLICY "purchase_items_select" ON public.purchase_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "purchase_items_insert" ON public.purchase_items FOR INSERT TO authenticated WITH CHECK (true);

-- SUPPLIERS
ALTER TABLE IF EXISTS public.suppliers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "suppliers_select" ON public.suppliers;
DROP POLICY IF EXISTS "suppliers_insert" ON public.suppliers;
DROP POLICY IF EXISTS "suppliers_update" ON public.suppliers;
CREATE POLICY "suppliers_select" ON public.suppliers FOR SELECT TO authenticated USING (true);
CREATE POLICY "suppliers_insert" ON public.suppliers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "suppliers_update" ON public.suppliers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Ensure stock_quantity column exists on products
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;

SELECT 'ALL PERMISSIONS AND RLS POLICIES FIXED!' as status;
