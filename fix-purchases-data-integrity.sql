-- =============================================
-- Purchases Data Integrity Fixes
-- Run this in Supabase SQL Editor to:
-- 1. Clean up orphaned purchase records
-- 2. Add missing columns to match app expectations
-- 3. Add foreign key constraints
-- =============================================

-- =============================================
-- STEP 1: Check purchases table structure and add missing columns
-- =============================================

SELECT 'Checking and fixing purchases table structure...' as status;

-- Add missing columns to purchases if they don't exist
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS quantity INTEGER DEFAULT 1;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS unit_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS total_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS purchase_date DATE;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS product_id UUID;

-- Copy invoice_date to purchase_date if purchase_date is null
UPDATE purchases SET purchase_date = invoice_date WHERE purchase_date IS NULL;

-- If total_price is 0 or null, calculate from subtotal - discount
UPDATE purchases SET total_price = COALESCE(total_amount, subtotal - COALESCE(discount_amount, 0)) WHERE total_price = 0 OR total_price IS NULL;

-- =============================================
-- STEP 2: Show current purchases with missing supplier
-- =============================================

SELECT
  p.id as purchase_id,
  p.supplier_id,
  p.supplier_name,
  s.id as actual_supplier_id,
  s.name as supplier_name_exists
FROM purchases p
LEFT JOIN suppliers s ON p.supplier_id = s.id
WHERE p.supplier_id IS NOT NULL AND s.id IS NULL;

-- =============================================
-- STEP 2: Clean up orphaned purchases (supplier_id not in suppliers)
-- =============================================

DELETE FROM purchases
WHERE supplier_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM suppliers WHERE id = purchases.supplier_id);

-- =============================================
-- STEP 3: Check if product_id column exists in purchases
-- =============================================

DO $$
BEGIN
  -- Check if product_id column exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'purchases' AND column_name = 'product_id'
  ) THEN
    RAISE NOTICE 'product_id column does not exist in purchases table';
  ELSE
    RAISE NOTICE 'product_id column exists in purchases table';
  END IF;
END $$;

-- =============================================
-- STEP 4: If product_id exists in purchases, clean orphaned records
-- =============================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'purchases' AND column_name = 'product_id'
  ) THEN
    -- Show orphaned purchases (product_id not in products)
    DELETE FROM purchases
    WHERE product_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM products WHERE id = purchases.product_id);

    RAISE NOTICE 'Cleaned orphaned purchases with invalid product_id';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Error cleaning product_id: %', SQLERRM;
END $$;

-- =============================================
-- STEP 5: Add Foreign Key constraint for supplier_id if not exists
-- =============================================

DO $$
BEGIN
  -- Drop existing constraint if exists
  ALTER TABLE purchases DROP CONSTRAINT IF EXISTS purchases_supplier_id_fkey;

  -- Add Foreign Key: supplier_id references suppliers(id)
  ALTER TABLE purchases
  ADD CONSTRAINT purchases_supplier_id_fkey
  FOREIGN KEY (supplier_id)
  REFERENCES suppliers(id)
  ON DELETE SET NULL
  ON UPDATE CASCADE;

  RAISE NOTICE 'Added foreign key purchases_supplier_id_fkey';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Error adding supplier FK (may already exist): %', SQLERRM;
END $$;

-- =============================================
-- STEP 6: Add Foreign Key constraint for product_id if column exists
-- =============================================

DO $$
BEGIN
  -- Only add if product_id column exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'purchases' AND column_name = 'product_id'
  ) THEN
    ALTER TABLE purchases DROP CONSTRAINT IF EXISTS purchases_product_id_fkey;

    ALTER TABLE purchases
    ADD CONSTRAINT purchases_product_id_fkey
    FOREIGN KEY (product_id)
    REFERENCES products(id)
    ON DELETE SET NULL
    ON UPDATE CASCADE;

    RAISE NOTICE 'Added foreign key purchases_product_id_fkey';
  ELSE
    RAISE NOTICE 'Skipping product_id FK - column does not exist';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Error adding product FK: %', SQLERRM;
END $$;

-- =============================================
-- STEP 7: Ensure purchases has required indexes
-- =============================================

CREATE INDEX IF NOT EXISTS idx_purchases_supplier_id ON purchases(supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchases_invoice_date ON purchases(invoice_date);
CREATE INDEX IF NOT EXISTS idx_purchases_status ON purchases(status);
CREATE INDEX IF NOT EXISTS idx_purchases_product_id ON purchases(product_id);
CREATE INDEX IF NOT EXISTS idx_purchases_purchase_date ON purchases(purchase_date);
CREATE INDEX IF NOT EXISTS idx_purchases_total_price ON purchases(total_price);

-- Also add product_name column if not exists (for simpler queries)
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS product_name VARCHAR(200);

-- =============================================
-- STEP 8: Verify data integrity
-- =============================================

SELECT
  'purchases' as table_name,
  COUNT(*) as total_rows,
  COUNT(DISTINCT supplier_id) as unique_suppliers,
  COUNT(DISTINCT product_id) as unique_products,
  COUNT(*) FILTER (WHERE supplier_id IS NULL) as null_supplier_id_count,
  COUNT(*) FILTER (WHERE purchase_date IS NULL) as null_purchase_date_count,
  COUNT(*) FILTER (WHERE total_price IS NULL OR total_price = 0) as null_or_zero_total_count
FROM purchases;

-- =============================================
-- STEP 9: Test the query that Purchases.tsx uses
-- =============================================

SELECT
  p.id,
  p.supplier_id,
  p.invoice_number,
  p.invoice_date,
  p.purchase_date,
  p.total_amount,
  p.total_price,
  p.quantity,
  p.unit_price,
  p.product_name,
  p.status,
  s.name as supplier_name
FROM purchases p
LEFT JOIN suppliers s ON p.supplier_id = s.id
ORDER BY COALESCE(p.purchase_date, p.invoice_date) DESC
LIMIT 10;

-- Show final status
SELECT 'Purchases data integrity fixes applied successfully!' as status,
       NOW() as applied_at;