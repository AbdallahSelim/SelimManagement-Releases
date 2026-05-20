-- Fix order_requests table: make requested_by nullable
-- Run this SQL to fix the foreign key constraint error

-- First, drop the foreign key constraint if it exists
ALTER TABLE order_requests DROP CONSTRAINT IF EXISTS order_requests_requested_by_fkey;

-- Then make requested_by nullable  
ALTER TABLE order_requests ALTER COLUMN requested_by DROP NOT NULL;

-- Drop existing policies first to avoid conflicts
DROP POLICY IF EXISTS "Anyone can insert order_request_items" ON order_request_items;
DROP POLICY IF EXISTS "Anyone can update order_request_items" ON order_request_items;
DROP POLICY IF EXISTS "Order request items insert policy" ON order_request_items;
DROP POLICY IF EXISTS "Order request items update policy" ON order_request_items;
DROP POLICY IF EXISTS "Anyone can view order_requests" ON order_requests;
DROP POLICY IF EXISTS "Anyone can insert order_requests" ON order_requests;
DROP POLICY IF EXISTS "Anyone can update order_requests" ON order_requests;
DROP POLICY IF EXISTS "Order requests view policy" ON order_requests;
DROP POLICY IF EXISTS "Order requests insert policy" ON order_requests;
DROP POLICY IF EXISTS "Order requests update policy" ON order_requests;

-- Add proper RLS policies for order_request_items
CREATE POLICY "Order request items insert policy" ON order_request_items
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Order request items update policy" ON order_request_items
  FOR UPDATE USING (auth.role() = 'authenticated');

-- Recreate order request functions with proper sequential numbering
-- Get next order request number (resets daily, starts from 1)
CREATE OR REPLACE FUNCTION get_next_order_request_number()
RETURNS TEXT AS $$
DECLARE
  v_date_str VARCHAR(10);
  v_count INTEGER;
  v_next_num INTEGER;
  v_sequence VARCHAR(4);
BEGIN
  v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');
  
  SELECT COUNT(*)
  INTO v_count
  FROM order_requests
  WHERE request_number LIKE 'OR-' || v_date_str || '%';
  
  v_next_num := v_count + 1;
  v_sequence := LPAD(v_next_num::TEXT, 4, '0');
  
  RETURN 'OR-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION get_next_order_request_number() TO authenticated, anon;

-- Get next purchase invoice number (sequential, daily reset, starts from 1)
CREATE OR REPLACE FUNCTION get_next_purchase_invoice_number()
RETURNS TEXT AS $$
DECLARE
  v_date_str VARCHAR(10);
  v_count INTEGER;
  v_next_num INTEGER;
  v_sequence VARCHAR(4);
BEGIN
  v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');
  
  SELECT COUNT(*)
  INTO v_count
  FROM purchases
  WHERE invoice_number LIKE 'PUR-' || v_date_str || '-%';
  
  v_next_num := v_count + 1;
  v_sequence := LPAD(v_next_num::TEXT, 4, '0');
  
  RETURN 'PUR-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_purchase_invoice_number() TO authenticated, anon;

-- Get next sales invoice number (sequential, daily reset, starts from 1)
CREATE OR REPLACE FUNCTION get_next_sale_invoice_number()
RETURNS TEXT AS $$
DECLARE
  v_date_str VARCHAR(10);
  v_count INTEGER;
  v_next_num INTEGER;
  v_sequence VARCHAR(4);
BEGIN
  v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');
  
  SELECT COUNT(*)
  INTO v_count
  FROM sales
  WHERE invoice_number LIKE 'INV-' || v_date_str || '-%';
  
  v_next_num := v_count + 1;
  v_sequence := LPAD(v_next_num::TEXT, 4, '0');
  
  RETURN 'INV-' || v_date_str || '-' || v_sequence;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_next_sale_invoice_number() TO authenticated, anon;

-- Ensure indexes exist
CREATE INDEX IF NOT EXISTS idx_order_request_items_order_request_id ON order_request_items(order_request_id);
CREATE INDEX IF NOT EXISTS idx_order_request_items_product_id ON order_request_items(product_id);
CREATE INDEX IF NOT EXISTS idx_order_requests_request_number ON order_requests(request_number);
CREATE INDEX IF NOT EXISTS idx_purchases_invoice_number ON purchases(invoice_number);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_number ON sales(invoice_number);

-- Fix RLS policies on order_requests
CREATE POLICY "Order requests view policy" ON order_requests
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Order requests insert policy" ON order_requests
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Order requests update policy" ON order_requests
  FOR UPDATE USING (auth.role() = 'authenticated');
