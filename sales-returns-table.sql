-- Create Sales Returns Table
-- This table stores return transactions for completed sales
-- Run this in your Supabase SQL Editor

-- Drop existing table if it exists (to fix FK constraint issues)
DROP TABLE IF EXISTS sales_returns CASCADE;

-- Create new table without FK constraint on returned_by
CREATE TABLE sales_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
  returned_by UUID,  -- No FK constraint - stores auth.uid()
  store_id UUID REFERENCES stores(id),
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  reason TEXT,
  items JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE sales_returns ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Allow all authenticated users to view returns" ON sales_returns
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow all authenticated users to insert returns" ON sales_returns
  FOR INSERT TO authenticated WITH CHECK (true);

-- Create indexes for faster queries
CREATE INDEX idx_sales_returns_sale_id ON sales_returns(sale_id);
CREATE INDEX idx_sales_returns_store_id ON sales_returns(store_id);
CREATE INDEX idx_sales_returns_created_at ON sales_returns(created_at DESC);

COMMENT ON TABLE sales_returns IS 'Stores return transactions for completed sales, including items being returned and refund amounts';
COMMENT ON COLUMN sales_returns.items IS 'JSON array of returned items: [{product_id, product_name, quantity, unit_price, subtotal}]';
