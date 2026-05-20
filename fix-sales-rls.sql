-- Fix RLS for sales tables

-- Enable RLS if not already
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

-- Drop existing policies and create new ones
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON sales;
DROP POLICY IF EXISTS "Enable insert for authenticated users" ON sales;
DROP POLICY IF EXISTS "sales_select" ON sales;
DROP POLICY IF EXISTS "sales_insert" ON sales;

CREATE POLICY "sales_select" ON sales FOR SELECT TO authenticated USING (true);
CREATE POLICY "sales_insert" ON sales FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "sales_update" ON sales FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Sales items
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON sales_items;
DROP POLICY IF EXISTS "Enable insert for authenticated users" ON sales_items;
DROP POLICY IF EXISTS "sales_items_select" ON sales_items;
DROP POLICY IF EXISTS "sales_items_insert" ON sales_items;

CREATE POLICY "sales_items_select" ON sales_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "sales_items_insert" ON sales_items FOR INSERT TO authenticated WITH CHECK (true);

-- Customers
DROP POLICY IF EXISTS "customers_select" ON customers;
DROP POLICY IF EXISTS "customers_insert" ON customers;
DROP POLICY IF EXISTS "customers_update" ON customers;

CREATE POLICY "customers_select" ON customers FOR SELECT TO authenticated USING (true);
CREATE POLICY "customers_insert" ON customers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "customers_update" ON customers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Grant table permissions
GRANT ALL ON sales TO authenticated;
GRANT ALL ON sales_items TO authenticated;
GRANT ALL ON customers TO authenticated;
