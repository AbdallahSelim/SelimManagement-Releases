-- Fix products prices - populate purchase_price from unit_price or store_price
UPDATE products SET purchase_price = COALESCE(unit_price, store_price, 0) WHERE purchase_price IS NULL OR purchase_price = 0;

-- Ensure all products have purchase_price
ALTER TABLE products ALTER COLUMN purchase_price SET DEFAULT 0;
ALTER TABLE products ALTER COLUMN purchase_price SET NOT NULL;

-- Show current products with prices
SELECT name, sku, unit_price, store_price, purchase_price FROM products LIMIT 20;