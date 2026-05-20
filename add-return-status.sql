-- Add returned status to sales table
-- Run this in Supabase SQL Editor

ALTER TABLE sales ADD COLUMN IF NOT EXISTS returned BOOLEAN DEFAULT FALSE;

-- Add index for faster queries
CREATE INDEX IF NOT EXISTS idx_sales_returned ON sales(returned) WHERE returned = true;
