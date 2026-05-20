-- =============================================
-- Fix Products ID to Support Any ID Format
-- Run this in Supabase SQL Editor
-- =============================================

-- Step 1: Drop all foreign keys that reference products.id
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS product_stock_product_id_fkey;
ALTER TABLE sale_items DROP CONSTRAINT IF EXISTS sale_items_product_id_fkey;
ALTER TABLE purchase_items DROP CONSTRAINT IF EXISTS purchase_items_product_id_fkey;
ALTER TABLE stock_transactions DROP CONSTRAINT IF EXISTS stock_transactions_product_id_fkey;
ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_items_product_id_fkey;
ALTER TABLE stock_count_entries DROP CONSTRAINT IF EXISTS stock_count_entries_product_id_fkey;
ALTER TABLE order_request_items DROP CONSTRAINT IF EXISTS order_request_items_product_id_fkey;
ALTER TABLE product_prices DROP CONSTRAINT IF EXISTS product_prices_product_id_fkey;
ALTER TABLE product_offers DROP CONSTRAINT IF EXISTS product_offers_product_id_fkey;
ALTER TABLE stock_notifications DROP CONSTRAINT IF EXISTS stock_notifications_product_id_fkey;
ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS stock_adjustments_product_id_fkey;

-- Step 2: Drop ALL dependent views that reference products table
DROP VIEW IF EXISTS product_sales_analysis;
DROP VIEW IF EXISTS low_stock_products;
DROP VIEW IF EXISTS product_inventory_summary;
DROP VIEW IF EXISTS product_revenue_summary;
DROP VIEW IF EXISTS products_with_stock;
DROP VIEW IF EXISTS store_inventory_view;
DROP VIEW IF EXISTS sales_product_summary;

-- Step 3: Drop primary key
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_pkey CASCADE;

-- Step 4: Change products.id column type to VARCHAR(255)
ALTER TABLE products ALTER COLUMN id TYPE VARCHAR(255);

-- Step 5: Add primary key back
ALTER TABLE products ADD PRIMARY KEY (id);

-- Step 6: Change all foreign key columns in related tables
ALTER TABLE product_stock ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE sale_items ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE purchase_items ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE stock_transactions ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE stock_transfer_items ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE stock_count_entries ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE order_request_items ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE product_prices ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE product_offers ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE stock_notifications ALTER COLUMN product_id TYPE VARCHAR(255);
ALTER TABLE stock_adjustments ALTER COLUMN product_id TYPE VARCHAR(255);

-- Step 7: Add foreign keys back
ALTER TABLE product_stock ADD CONSTRAINT product_stock_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE sale_items ADD CONSTRAINT sale_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE purchase_items ADD CONSTRAINT purchase_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE stock_transactions ADD CONSTRAINT stock_transactions_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE stock_transfer_items ADD CONSTRAINT stock_transfer_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE stock_count_entries ADD CONSTRAINT stock_count_entries_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE order_request_items ADD CONSTRAINT order_request_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE product_prices ADD CONSTRAINT product_prices_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE product_offers ADD CONSTRAINT product_offers_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE stock_notifications ADD CONSTRAINT stock_notifications_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE stock_adjustments ADD CONSTRAINT stock_adjustments_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

-- Step 8: Update product_stock composite unique constraint
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS product_stock_product_store_unique;
ALTER TABLE product_stock ADD CONSTRAINT product_stock_product_store_unique
    UNIQUE (product_id, store_id);

-- Step 9: Create indexes
DROP INDEX IF EXISTS idx_product_stock_product_id;
DROP INDEX IF EXISTS idx_sale_items_product_id;
DROP INDEX IF EXISTS idx_purchase_items_product_id;
DROP INDEX IF EXISTS idx_stock_transactions_product_id;
DROP INDEX IF EXISTS idx_stock_transfer_items_product_id;
DROP INDEX IF EXISTS idx_stock_count_entries_product_id;
DROP INDEX IF EXISTS idx_order_request_items_product_id;
DROP INDEX IF EXISTS idx_product_prices_product_id;
DROP INDEX IF EXISTS idx_product_offers_product_id;
DROP INDEX IF EXISTS idx_stock_notifications_product_id;
DROP INDEX IF EXISTS idx_stock_adjustments_product_id;

CREATE INDEX idx_product_stock_product_id ON product_stock(product_id);
CREATE INDEX idx_sale_items_product_id ON sale_items(product_id);
CREATE INDEX idx_purchase_items_product_id ON purchase_items(product_id);
CREATE INDEX idx_stock_transactions_product_id ON stock_transactions(product_id);
CREATE INDEX idx_stock_transfer_items_product_id ON stock_transfer_items(product_id);
CREATE INDEX idx_stock_count_entries_product_id ON stock_count_entries(product_id);
CREATE INDEX idx_order_request_items_product_id ON order_request_items(product_id);
CREATE INDEX idx_product_prices_product_id ON product_prices(product_id);
CREATE INDEX idx_product_offers_product_id ON product_offers(product_id);
CREATE INDEX idx_stock_notifications_product_id ON stock_notifications(product_id);
CREATE INDEX idx_stock_adjustments_product_id ON stock_adjustments(product_id);

-- Step 10: Recreate common views
CREATE OR REPLACE VIEW product_sales_analysis AS
SELECT
    p.id as product_id,
    p.name as product_name,
    p.category,
    p.barcode,
    COALESCE(SUM(si.quantity), 0) as total_sold,
    COALESCE(SUM(si.total_price), 0) as total_revenue,
    COUNT(DISTINCT s.id) as sale_count
FROM products p
LEFT JOIN sale_items si ON p.id = si.product_id
LEFT JOIN sales s ON si.sale_id = s.id
GROUP BY p.id, p.name, p.category, p.barcode;

CREATE OR REPLACE VIEW low_stock_products AS
SELECT
    p.id,
    p.name,
    p.barcode,
    p.category,
    COALESCE(SUM(ps.stock_quantity), 0) as total_stock,
    p.min_stock_alert
FROM products p
LEFT JOIN product_stock ps ON p.id = ps.product_id
GROUP BY p.id, p.name, p.barcode, p.category, p.min_stock_alert
HAVING COALESCE(SUM(ps.stock_quantity), 0) <= p.min_stock_alert;

-- Step 11: Create function for auto-generating product IDs
DROP FUNCTION IF EXISTS generate_product_id();

CREATE OR REPLACE FUNCTION generate_product_id()
RETURNS TEXT AS $$
DECLARE
    v_next_num INTEGER;
    v_max_num TEXT;
BEGIN
    SELECT MAX(id::integer) INTO v_max_num FROM products WHERE id ~ '^[0-9]+$';
    v_next_num := COALESCE(v_max_num::integer, 0) + 1;
    RETURN v_next_num::TEXT;
EXCEPTION WHEN OTHERS THEN
    RETURN 'P' || EXTRACT(MILLISECONDS FROM NOW())::TEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION generate_product_id() TO authenticated;
GRANT EXECUTE ON FUNCTION generate_product_id() TO anon;

-- Step 12: Refresh schema cache
NOTIFY pgrst, 'reload schema';

SELECT 'Products ID changed to VARCHAR(255) - supports any ID format!' as status;