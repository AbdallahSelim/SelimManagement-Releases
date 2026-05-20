-- Add all missing columns to products table
ALTER TABLE products
ADD COLUMN IF NOT EXISTS name_ar TEXT,
ADD COLUMN IF NOT EXISTS sku TEXT,
ADD COLUMN IF NOT EXISTS description TEXT,
ADD COLUMN IF NOT EXISTS min_stock_alert INTEGER DEFAULT 5,
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS store_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS field_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS is_on_sale BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS sale_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS bulk_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS min_qty_for_discount INTEGER DEFAULT 1;

-- Add comments for documentation
COMMENT ON COLUMN products.name_ar IS 'Product name in Arabic';
COMMENT ON COLUMN products.sku IS 'Stock Keeping Unit';
COMMENT ON COLUMN products.description IS 'Product description';
COMMENT ON COLUMN products.min_stock_alert IS 'Minimum stock level for alerts';
COMMENT ON COLUMN products.is_active IS 'Whether the product is active';
COMMENT ON COLUMN products.store_price IS 'Price for store sales';
COMMENT ON COLUMN products.field_price IS 'Price for field sales';
COMMENT ON COLUMN products.is_on_sale IS 'Whether the product is on sale';
COMMENT ON COLUMN products.sale_price IS 'Sale price when on sale';
COMMENT ON COLUMN products.bulk_price IS 'Price for bulk purchases';
COMMENT ON COLUMN products.min_qty_for_discount IS 'Minimum quantity required to get bulk price';
