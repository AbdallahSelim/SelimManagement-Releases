-- Add store_price column to stores table
ALTER TABLE stores
ADD COLUMN IF NOT EXISTS store_price NUMERIC(12, 2) DEFAULT 0;

-- Update existing stores with default prices based on store category
UPDATE stores
SET store_price = CASE
    WHEN store_category = 'store' THEN 15.00
    WHEN store_category = 'warehouse' THEN 10.00
    WHEN store_category = 'field' THEN 20.00
    ELSE 0
END
WHERE store_price IS NULL OR store_price = 0;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_stores_store_price ON stores(store_price);
