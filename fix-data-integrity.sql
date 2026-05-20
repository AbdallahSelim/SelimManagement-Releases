-- =============================================
-- Data Integrity Fixes
-- Run this in Supabase SQL Editor to:
-- 1. Clean up existing orphaned records
-- 2. Add foreign key constraints to prevent future issues
-- =============================================

-- =============================================
-- STEP 1: Clean up existing orphaned records
-- =============================================

-- Show orphaned product_stock records (store_id not in stores table)
SELECT
  ps.id as orphaned_id,
  ps.product_id,
  ps.store_id,
  p.name as product_name,
  s.name_en as store_name
FROM product_stock ps
LEFT JOIN stores s ON ps.store_id = s.id
LEFT JOIN products p ON ps.product_id = p.id
WHERE s.id IS NULL;

-- Delete orphaned product_stock records
DELETE FROM product_stock
WHERE id IN (
  SELECT ps.id
  FROM product_stock ps
  LEFT JOIN stores s ON ps.store_id = s.id
  WHERE s.id IS NULL
);

-- Show orphaned product_stock records (product_id not in products table)
SELECT
  ps.id as orphaned_id,
  ps.product_id,
  ps.store_id,
  p.name as product_name,
  s.name_en as store_name
FROM product_stock ps
LEFT JOIN products p ON ps.product_id = p.id
LEFT JOIN stores s ON ps.store_id = s.id
WHERE p.id IS NULL;

-- Delete orphaned product_stock records (no valid product)
DELETE FROM product_stock
WHERE id IN (
  SELECT ps.id
  FROM product_stock ps
  LEFT JOIN products p ON ps.product_id = p.id
  WHERE p.id IS NULL
);

-- =============================================
-- STEP 2: Remove duplicate product_stock entries
-- Keep the one with highest stock_quantity per product_id + store_id
-- =============================================

-- Find duplicates
SELECT
  product_id,
  store_id,
  COUNT(*) as duplicate_count,
  MAX(stock_quantity) as max_stock
FROM product_stock
GROUP BY product_id, store_id
HAVING COUNT(*) > 1;

-- Remove duplicates (keep row with highest stock_quantity)
DELETE FROM product_stock
WHERE id NOT IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY product_id, store_id ORDER BY stock_quantity DESC) as rn
    FROM product_stock
  ) sub WHERE rn = 1
);

-- =============================================
-- STEP 3: Add Foreign Key Constraints
-- =============================================

-- Drop existing foreign keys if they exist (to re-add properly)
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS fk_product_stock_product;
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS fk_product_stock_store;
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS product_stock_product_id_fkey;
ALTER TABLE product_stock DROP CONSTRAINT IF EXISTS product_stock_store_id_fkey;

-- Add Foreign Key: product_id references products(id)
-- This prevents inserting/updating product_stock with invalid product_id
ALTER TABLE product_stock
ADD CONSTRAINT product_stock_product_id_fkey
FOREIGN KEY (product_id)
REFERENCES products(id)
ON DELETE CASCADE
ON UPDATE CASCADE;

-- Add Foreign Key: store_id references stores(id)
-- This prevents inserting/updating product_stock with invalid store_id
ALTER TABLE product_stock
ADD CONSTRAINT product_stock_store_id_fkey
FOREIGN KEY (store_id)
REFERENCES stores(id)
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- =============================================
-- STEP 4: Add unique constraint to prevent future duplicates
-- =============================================

-- Remove any remaining duplicates first
DELETE FROM product_stock
WHERE id NOT IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY product_id, store_id ORDER BY id) as rn
    FROM product_stock
  ) sub WHERE rn = 1
);

-- Add unique constraint
ALTER TABLE product_stock
ADD CONSTRAINT product_stock_product_id_store_id_unique
UNIQUE (product_id, store_id);

-- =============================================
-- STEP 5: Add validation trigger for store_id
-- Prevents null or invalid store_id
-- =============================================

CREATE OR REPLACE FUNCTION validate_product_stock_store()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if store_id is provided
  IF NEW.store_id IS NULL THEN
    RAISE EXCEPTION 'product_stock.store_id cannot be NULL';
  END IF;

  -- Check if store exists
  IF NOT EXISTS (SELECT 1 FROM stores WHERE id = NEW.store_id) THEN
    RAISE EXCEPTION 'Invalid store_id: % - store does not exist', NEW.store_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop trigger if exists and re-create
DROP TRIGGER IF EXISTS trigger_validate_product_stock_store ON product_stock;
CREATE TRIGGER trigger_validate_product_stock_store
  BEFORE INSERT OR UPDATE OF store_id ON product_stock
  FOR EACH ROW
  EXECUTE FUNCTION validate_product_stock_store();

-- =============================================
-- STEP 6: Similar cleanup for other tables with foreign keys
-- =============================================

-- Clean up stock_transactions
DELETE FROM stock_transactions
WHERE product_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM products WHERE id = stock_transactions.product_id);

DELETE FROM stock_transactions
WHERE store_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM stores WHERE id = stock_transactions.store_id);

-- Clean up stock_count_entries
DELETE FROM stock_count_entries
WHERE NOT EXISTS (SELECT 1 FROM stock_count_sessions WHERE id = stock_count_entries.session_id);

DELETE FROM stock_count_entries
WHERE product_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM products WHERE id = stock_count_entries.product_id);

-- Clean up stock_transfers
DELETE FROM stock_transfers
WHERE from_store_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM stores WHERE id = stock_transfers.from_store_id);

DELETE FROM stock_transfers
WHERE to_store_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM stores WHERE id = stock_transfers.to_store_id);

-- =============================================
-- STEP 7: Add indexes for better performance
-- =============================================

CREATE INDEX IF NOT EXISTS idx_product_stock_product_id ON product_stock(product_id);
CREATE INDEX IF NOT EXISTS idx_product_stock_store_id ON product_stock(store_id);
CREATE INDEX IF NOT EXISTS idx_product_stock_stock_quantity ON product_stock(stock_quantity);
CREATE INDEX IF NOT EXISTS idx_stock_transactions_product_id ON stock_transactions(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_transactions_store_id ON stock_transactions(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transactions_reference ON stock_transactions(reference_number);

-- =============================================
-- VERIFICATION: Check data integrity
-- =============================================

SELECT
  'product_stock' as table_name,
  COUNT(*) as total_rows,
  COUNT(DISTINCT product_id) as unique_products,
  COUNT(DISTINCT store_id) as unique_stores,
  COUNT(*) FILTER (WHERE store_id IS NULL) as null_store_id_count,
  COUNT(*) FILTER (WHERE product_id IS NULL) as null_product_id_count
FROM product_stock

UNION ALL

SELECT
  'stores' as table_name,
  COUNT(*) as total_rows,
  COUNT(DISTINCT id) as unique_products,
  0 as unique_stores,
  0 as null_store_id_count,
  0 as null_product_id_count
FROM stores;

-- Show final status
SELECT 'Data integrity fixes applied successfully!' as status,
       NOW() as applied_at;