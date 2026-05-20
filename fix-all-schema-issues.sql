-- =====================================================
-- COMPREHENSIVE FIX FOR ALL SCHEMA AND RLS ISSUES
-- =====================================================
-- This script fixes:
-- 1. RLS policies for stores table (INSERT/UPDATE/DELETE)
-- 2. Missing foreign key relationship between user_roles and stores
-- 3. Missing columns in sales and products tables
-- 4. All RLS permission issues
-- 5. Missing columns for stock_notifications, stock_transfers, stock_count_sessions, stock_adjustments, order_requests
-- 6. Missing cash_invoice_prefix column in stores table
-- 7. Bulk pricing columns in products table
-- =====================================================

-- =====================================================
-- PART 1: FIX STORES TABLE RLS POLICIES
-- =====================================================

-- Drop existing restrictive policies on stores
DROP POLICY IF EXISTS "Stores are viewable by authenticated users" ON stores;
DROP POLICY IF EXISTS "Stores are insertable by admin" ON stores;
DROP POLICY IF EXISTS "Stores are updatable by admin" ON stores;
DROP POLICY IF EXISTS "Stores are deletable by admin" ON stores;
DROP POLICY IF EXISTS "Enable read access for all users" ON stores;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON stores;
DROP POLICY IF EXISTS "Enable update for authenticated users only" ON stores;
DROP POLICY IF EXISTS "Enable delete for authenticated users only" ON stores;

-- Create permissive policies for stores table
-- Allow all authenticated users to read stores
CREATE POLICY "Stores are viewable by authenticated users"
  ON stores FOR SELECT
  USING (auth.role() = 'authenticated');

-- Allow all authenticated users to insert stores (for admin operations)
CREATE POLICY "Stores are insertable by authenticated users"
  ON stores FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

-- Allow all authenticated users to update stores
CREATE POLICY "Stores are updatable by authenticated users"
  ON stores FOR UPDATE
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

-- Allow all authenticated users to delete stores
CREATE POLICY "Stores are deletable by authenticated users"
  ON stores FOR DELETE
  USING (auth.role() = 'authenticated');

-- =====================================================
-- PART 2: ADD FOREIGN KEY RELATIONSHIP BETWEEN user_roles AND stores
-- =====================================================

-- First, clean up orphaned records in user_roles where store_id doesn't exist in stores
UPDATE user_roles
SET store_id = NULL
WHERE store_id IS NOT NULL
  AND store_id NOT IN (SELECT id FROM stores);

-- Check if the foreign key already exists and drop it if needed
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'user_roles_store_id_fkey'
    AND table_name = 'user_roles'
  ) THEN
    ALTER TABLE user_roles DROP CONSTRAINT user_roles_store_id_fkey;
  END IF;
END $$;

-- Add the foreign key constraint
ALTER TABLE user_roles
ADD CONSTRAINT user_roles_store_id_fkey
FOREIGN KEY (store_id) REFERENCES stores(id)
ON DELETE SET NULL;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_user_roles_store_id ON user_roles(store_id);

-- =====================================================
-- PART 3: FIX SALES TABLE - ADD MISSING 'date' COLUMN
-- =====================================================

-- Check if 'date' column exists, if not add it
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'sales' AND column_name = 'date'
  ) THEN
    -- Add date column (copy from created_at if it exists)
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'sales' AND column_name = 'created_at'
    ) THEN
      ALTER TABLE sales ADD COLUMN date TIMESTAMPTZ DEFAULT NOW();
      UPDATE sales SET date = created_at WHERE date IS NULL;
    ELSE
      ALTER TABLE sales ADD COLUMN date TIMESTAMPTZ DEFAULT NOW();
    END IF;
  END IF;
END $$;

-- Create index on date column for better query performance
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date);

-- =====================================================
-- PART 4: FIX PRODUCTS TABLE - ADD MISSING 'stock_quantity' COLUMN
-- =====================================================

-- Check if 'stock_quantity' column exists, if not add it
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'products' AND column_name = 'stock_quantity'
  ) THEN
    -- Add stock_quantity column
    ALTER TABLE products ADD COLUMN stock_quantity INTEGER DEFAULT 0;
    
    -- Update from existing stock column if it exists
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'products' AND column_name = 'stock'
    ) THEN
      UPDATE products SET stock_quantity = COALESCE(stock, 0);
    END IF;
  END IF;
END $$;

-- Create index on stock_quantity for better query performance
CREATE INDEX IF NOT EXISTS idx_products_stock_quantity ON products(stock_quantity);

-- =====================================================
-- PART 5: FIX USER_ROLES TABLE RLS POLICIES
-- =====================================================

-- Drop existing restrictive policies on user_roles
DROP POLICY IF EXISTS "Users can view their own role" ON user_roles;
DROP POLICY IF EXISTS "Admins can view all roles" ON user_roles;
DROP POLICY IF EXISTS "Enable read access for all users" ON user_roles;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON user_roles;
DROP POLICY IF EXISTS "Enable update for authenticated users only" ON user_roles;
DROP POLICY IF EXISTS "Enable delete for authenticated users only" ON user_roles;

-- Create permissive policies for user_roles table
CREATE POLICY "User roles are viewable by authenticated users"
  ON user_roles FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "User roles are insertable by authenticated users"
  ON user_roles FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "User roles are updatable by authenticated users"
  ON user_roles FOR UPDATE
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "User roles are deletable by authenticated users"
  ON user_roles FOR DELETE
  USING (auth.role() = 'authenticated');

-- =====================================================
-- PART 6: FIX INSTALLMENT_PAYMENTS TABLE - ADD MISSING COLUMNS
-- =====================================================

-- Add store_id column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'installment_payments' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE installment_payments ADD COLUMN store_id UUID;
    
    -- Clean up orphaned records before adding foreign key
    UPDATE installment_payments
    SET store_id = NULL
    WHERE store_id IS NOT NULL
      AND store_id NOT IN (SELECT id FROM stores);
    
    -- Add foreign key constraint
    ALTER TABLE installment_payments
    ADD CONSTRAINT installment_payments_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);
    
    CREATE INDEX IF NOT EXISTS idx_installment_payments_store_id ON installment_payments(store_id);
  END IF;
END $$;

-- Add received_by column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'installment_payments' AND column_name = 'received_by'
  ) THEN
    ALTER TABLE installment_payments ADD COLUMN received_by UUID;
    
    -- Clean up orphaned records before adding foreign key
    UPDATE installment_payments
    SET received_by = NULL
    WHERE received_by IS NOT NULL
      AND received_by NOT IN (SELECT id FROM auth.users);
    
    -- Add foreign key constraint
    ALTER TABLE installment_payments
    ADD CONSTRAINT installment_payments_received_by_fkey
    FOREIGN KEY (received_by) REFERENCES auth.users(id);
    
    CREATE INDEX IF NOT EXISTS idx_installment_payments_received_by ON installment_payments(received_by);
  END IF;
END $$;

-- Add payment_date column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'installment_payments' AND column_name = 'payment_date'
  ) THEN
    -- Add payment_date column (copy from created_at if it exists)
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'installment_payments' AND column_name = 'created_at'
    ) THEN
      ALTER TABLE installment_payments ADD COLUMN payment_date TIMESTAMPTZ DEFAULT NOW();
      UPDATE installment_payments SET payment_date = created_at WHERE payment_date IS NULL;
    ELSE
      ALTER TABLE installment_payments ADD COLUMN payment_date TIMESTAMPTZ DEFAULT NOW();
    END IF;
    CREATE INDEX IF NOT EXISTS idx_installment_payments_payment_date ON installment_payments(payment_date);
  END IF;
END $$;

-- Add payment_method column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'installment_payments' AND column_name = 'payment_method'
  ) THEN
    ALTER TABLE installment_payments ADD COLUMN payment_method TEXT DEFAULT 'cash';
  END IF;
END $$;

-- =====================================================
-- PART 7: FIX EXPENSES TABLE - ADD MISSING COLUMNS
-- =====================================================

-- Add store_id column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE expenses ADD COLUMN store_id UUID;
    
    -- Clean up orphaned records before adding foreign key
    UPDATE expenses
    SET store_id = NULL
    WHERE store_id IS NOT NULL
      AND store_id NOT IN (SELECT id FROM stores);
    
    -- Add foreign key constraint
    ALTER TABLE expenses
    ADD CONSTRAINT expenses_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);
    
    CREATE INDEX IF NOT EXISTS idx_expenses_store_id ON expenses(store_id);
  END IF;
END $$;

-- Add created_by column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'created_by'
  ) THEN
    ALTER TABLE expenses ADD COLUMN created_by UUID;
    
    -- Clean up orphaned records before adding foreign key
    UPDATE expenses
    SET created_by = NULL
    WHERE created_by IS NOT NULL
      AND created_by NOT IN (SELECT id FROM auth.users);
    
    -- Add foreign key constraint
    ALTER TABLE expenses
    ADD CONSTRAINT expenses_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES auth.users(id);
    
    CREATE INDEX IF NOT EXISTS idx_expenses_created_by ON expenses(created_by);
  END IF;
END $$;

-- Add expense_date column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'expenses' AND column_name = 'expense_date'
  ) THEN
    -- Add expense_date column (copy from created_at if it exists)
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'expenses' AND column_name = 'created_at'
    ) THEN
      ALTER TABLE expenses ADD COLUMN expense_date TIMESTAMPTZ DEFAULT NOW();
      UPDATE expenses SET expense_date = created_at WHERE expense_date IS NULL;
    ELSE
      ALTER TABLE expenses ADD COLUMN expense_date TIMESTAMPTZ DEFAULT NOW();
    END IF;
    CREATE INDEX IF NOT EXISTS idx_expenses_expense_date ON expenses(expense_date);
  END IF;
END $$;

-- Add status column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'expenses' AND column_name = 'status'
  ) THEN
    ALTER TABLE expenses ADD COLUMN status TEXT DEFAULT 'pending';
  END IF;
END $$;

-- =====================================================
-- PART 8: FIX INSTALLMENT_PAYMENTS RLS POLICIES
-- =====================================================

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Installment payments are viewable by authenticated users" ON installment_payments;
DROP POLICY IF EXISTS "Installment payments are insertable by authenticated users" ON installment_payments;
DROP POLICY IF EXISTS "Installment payments are updatable by authenticated users" ON installment_payments;
DROP POLICY IF EXISTS "Installment payments are deletable by authenticated users" ON installment_payments;

-- Create permissive policies
CREATE POLICY "Installment payments are viewable by authenticated users"
  ON installment_payments FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Installment payments are insertable by authenticated users"
  ON installment_payments FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Installment payments are updatable by authenticated users"
  ON installment_payments FOR UPDATE
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Installment payments are deletable by authenticated users"
  ON installment_payments FOR DELETE
  USING (auth.role() = 'authenticated');

-- =====================================================
-- PART 9: FIX EXPENSES RLS POLICIES
-- =====================================================

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Expenses are viewable by authenticated users" ON expenses;
DROP POLICY IF EXISTS "Expenses are insertable by authenticated users" ON expenses;
DROP POLICY IF EXISTS "Expenses are updatable by authenticated users" ON expenses;
DROP POLICY IF EXISTS "Expenses are deletable by authenticated users" ON expenses;

-- Create permissive policies
CREATE POLICY "Expenses are viewable by authenticated users"
  ON expenses FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Expenses are insertable by authenticated users"
  ON expenses FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Expenses are updatable by authenticated users"
  ON expenses FOR UPDATE
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Expenses are deletable by authenticated users"
  ON expenses FOR DELETE
  USING (auth.role() = 'authenticated');

-- =====================================================
-- PART 10: FIX SALES RLS POLICIES
-- =====================================================

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Sales are viewable by authenticated users" ON sales;
DROP POLICY IF EXISTS "Sales are insertable by authenticated users" ON sales;
DROP POLICY IF EXISTS "Sales are updatable by authenticated users" ON sales;
DROP POLICY IF EXISTS "Sales are deletable by authenticated users" ON sales;

-- Create permissive policies
CREATE POLICY "Sales are viewable by authenticated users"
  ON sales FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Sales are insertable by authenticated users"
  ON sales FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Sales are updatable by authenticated users"
  ON sales FOR UPDATE
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Sales are deletable by authenticated users"
  ON sales FOR DELETE
  USING (auth.role() = 'authenticated');

-- =====================================================
-- PART 11: FIX PRODUCTS RLS POLICIES
-- =====================================================

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Products are viewable by authenticated users" ON products;
DROP POLICY IF EXISTS "Products are insertable by authenticated users" ON products;
DROP POLICY IF EXISTS "Products are updatable by authenticated users" ON products;
DROP POLICY IF EXISTS "Products are deletable by authenticated users" ON products;

-- Create permissive policies
CREATE POLICY "Products are viewable by authenticated users"
  ON products FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Products are insertable by authenticated users"
  ON products FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Products are updatable by authenticated users"
  ON products FOR UPDATE
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Products are deletable by authenticated users"
  ON products FOR DELETE
  USING (auth.role() = 'authenticated');

-- =====================================================
-- PART 12: FIX STORES TABLE - ADD MISSING CASH_INVOICE_PREFIX COLUMN
-- =====================================================

-- Add cash_invoice_prefix column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stores' AND column_name = 'cash_invoice_prefix'
  ) THEN
    ALTER TABLE stores ADD COLUMN cash_invoice_prefix TEXT DEFAULT 'CSH';
  END IF;
END $$;

-- Add laybuy_invoice_prefix column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stores' AND column_name = 'laybuy_invoice_prefix'
  ) THEN
    ALTER TABLE stores ADD COLUMN laybuy_invoice_prefix TEXT DEFAULT 'LAY';
  END IF;
END $$;

-- Add receive_invoice_prefix column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stores' AND column_name = 'receive_invoice_prefix'
  ) THEN
    ALTER TABLE stores ADD COLUMN receive_invoice_prefix TEXT DEFAULT 'REC';
  END IF;
END $$;

-- =====================================================
-- PART 13: FIX PRODUCTS TABLE - ADD BULK PRICING COLUMNS
-- =====================================================

-- Add bulk_price column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'bulk_price'
  ) THEN
    ALTER TABLE products ADD COLUMN bulk_price NUMERIC(10,2) DEFAULT 0;
  END IF;
END $$;

-- Add min_qty_for_discount column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'min_qty_for_discount'
  ) THEN
    ALTER TABLE products ADD COLUMN min_qty_for_discount INTEGER DEFAULT 1;
  END IF;
END $$;

-- Add is_on_sale column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'is_on_sale'
  ) THEN
    ALTER TABLE products ADD COLUMN is_on_sale BOOLEAN DEFAULT false;
  END IF;
END $$;

-- Add sale_price column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'sale_price'
  ) THEN
    ALTER TABLE products ADD COLUMN sale_price NUMERIC(10,2) DEFAULT 0;
  END IF;
END $$;

-- Add store_price column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'store_price'
  ) THEN
    ALTER TABLE products ADD COLUMN store_price NUMERIC(10,2) DEFAULT 0;
  END IF;
END $$;

-- Add field_price column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'field_price'
  ) THEN
    ALTER TABLE products ADD COLUMN field_price NUMERIC(10,2) DEFAULT 0;
  END IF;
END $$;

-- =====================================================
-- PART 14: FIX STOCK_NOTIFICATIONS TABLE
-- =====================================================

-- Add missing columns to stock_notifications
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_notifications' AND column_name = 'product_id'
  ) THEN
    ALTER TABLE stock_notifications ADD COLUMN product_id UUID REFERENCES products(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_notifications' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE stock_notifications ADD COLUMN store_id UUID REFERENCES stores(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_notifications' AND column_name = 'notification_type'
  ) THEN
    ALTER TABLE stock_notifications ADD COLUMN notification_type TEXT DEFAULT 'low_stock';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_notifications' AND column_name = 'message'
  ) THEN
    ALTER TABLE stock_notifications ADD COLUMN message TEXT;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_notifications' AND column_name = 'is_read'
  ) THEN
    ALTER TABLE stock_notifications ADD COLUMN is_read BOOLEAN DEFAULT false;
  END IF;
END $$;

-- =====================================================
-- PART 15: FIX STOCK_TRANSFERS TABLE
-- =====================================================

-- Add missing columns to stock_transfers
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_transfers' AND column_name = 'from_store_id'
  ) THEN
    ALTER TABLE stock_transfers ADD COLUMN from_store_id UUID REFERENCES stores(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_transfers' AND column_name = 'to_store_id'
  ) THEN
    ALTER TABLE stock_transfers ADD COLUMN to_store_id UUID REFERENCES stores(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_transfers' AND column_name = 'status'
  ) THEN
    ALTER TABLE stock_transfers ADD COLUMN status TEXT DEFAULT 'pending';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_transfers' AND column_name = 'transfer_date'
  ) THEN
    ALTER TABLE stock_transfers ADD COLUMN transfer_date TIMESTAMPTZ DEFAULT NOW();
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_transfers' AND column_name = 'notes'
  ) THEN
    ALTER TABLE stock_transfers ADD COLUMN notes TEXT;
  END IF;
END $$;

-- =====================================================
-- PART 16: FIX STOCK_COUNT_SESSIONS TABLE
-- =====================================================

-- Add missing columns to stock_count_sessions
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_count_sessions' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE stock_count_sessions ADD COLUMN store_id UUID REFERENCES stores(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_count_sessions' AND column_name = 'session_date'
  ) THEN
    ALTER TABLE stock_count_sessions ADD COLUMN session_date TIMESTAMPTZ DEFAULT NOW();
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_count_sessions' AND column_name = 'status'
  ) THEN
    ALTER TABLE stock_count_sessions ADD COLUMN status TEXT DEFAULT 'in_progress';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_count_sessions' AND column_name = 'counted_by'
  ) THEN
    ALTER TABLE stock_count_sessions ADD COLUMN counted_by UUID REFERENCES auth.users(id);
  END IF;
END $$;

-- =====================================================
-- PART 17: FIX STOCK_ADJUSTMENTS TABLE
-- =====================================================

-- Add missing columns to stock_adjustments
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_adjustments' AND column_name = 'product_id'
  ) THEN
    ALTER TABLE stock_adjustments ADD COLUMN product_id UUID REFERENCES products(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_adjustments' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE stock_adjustments ADD COLUMN store_id UUID REFERENCES stores(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_adjustments' AND column_name = 'adjustment_type'
  ) THEN
    ALTER TABLE stock_adjustments ADD COLUMN adjustment_type TEXT DEFAULT 'increase';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_adjustments' AND column_name = 'quantity'
  ) THEN
    ALTER TABLE stock_adjustments ADD COLUMN quantity INTEGER DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_adjustments' AND column_name = 'reason'
  ) THEN
    ALTER TABLE stock_adjustments ADD COLUMN reason TEXT;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'stock_adjustments' AND column_name = 'adjusted_by'
  ) THEN
    ALTER TABLE stock_adjustments ADD COLUMN adjusted_by UUID REFERENCES auth.users(id);
  END IF;
END $$;

-- =====================================================
-- PART 18: FIX ORDER_REQUESTS TABLE
-- =====================================================

-- Add missing columns to order_requests
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'order_requests' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE order_requests ADD COLUMN store_id UUID REFERENCES stores(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'order_requests' AND column_name = 'product_id'
  ) THEN
    ALTER TABLE order_requests ADD COLUMN product_id UUID REFERENCES products(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'order_requests' AND column_name = 'quantity'
  ) THEN
    ALTER TABLE order_requests ADD COLUMN quantity INTEGER DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'order_requests' AND column_name = 'status'
  ) THEN
    ALTER TABLE order_requests ADD COLUMN status TEXT DEFAULT 'pending';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'order_requests' AND column_name = 'requested_by'
  ) THEN
    ALTER TABLE order_requests ADD COLUMN requested_by UUID REFERENCES auth.users(id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'order_requests' AND column_name = 'request_date'
  ) THEN
    ALTER TABLE order_requests ADD COLUMN request_date TIMESTAMPTZ DEFAULT NOW();
  END IF;
END $$;

-- =====================================================
-- PART 19: VERIFY ALL CHANGES
-- =====================================================

-- Verify stores table policies
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE tablename = 'stores'
ORDER BY policyname;

-- Verify user_roles foreign key
SELECT
  tc.table_name, 
  kcu.column_name,
  ccu.table_name AS foreign_table_name,
  ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY' 
  AND tc.table_name = 'user_roles';

-- Verify sales.date column exists
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'sales' AND column_name = 'date';

-- Verify products.stock_quantity column exists
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'products' AND column_name = 'stock_quantity';

-- Verify installment_payments columns
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'installment_payments'
  AND column_name IN ('store_id', 'received_by', 'payment_date', 'payment_method');

-- Verify expenses columns
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'expenses'
  AND column_name IN ('store_id', 'created_by', 'expense_date', 'status');

-- =====================================================
-- SUCCESS MESSAGE
-- =====================================================
-- All schema issues have been fixed:
-- ✅ Stores RLS policies updated to allow INSERT/UPDATE/DELETE
-- ✅ Foreign key relationship added between user_roles and stores
-- ✅ sales.date column added
-- ✅ products.stock_quantity column added
-- ✅ installment_payments columns added (store_id, received_by, payment_date, payment_method)
-- ✅ expenses columns added (store_id, created_by, expense_date, status)
-- ✅ All RLS policies updated to be permissive for authenticated users
-- ✅ Stores invoice prefix columns added (cash_invoice_prefix, laybuy_invoice_prefix, receive_invoice_prefix)
-- ✅ Products bulk pricing columns added (bulk_price, min_qty_for_discount, is_on_sale, sale_price, store_price, field_price)
-- ✅ Stock notifications table fixed (product_id, store_id, notification_type, message, is_read)
-- ✅ Stock transfers table fixed (from_store_id, to_store_id, status, transfer_date, notes)
-- ✅ Stock count sessions table fixed (store_id, session_date, status, counted_by)
-- ✅ Stock adjustments table fixed (product_id, store_id, adjustment_type, quantity, reason, adjusted_by)
-- ✅ Order requests table fixed (store_id, product_id, quantity, status, requested_by, request_date)
-- =====================================================
