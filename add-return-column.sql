-- Add returned column to sales table to track which invoices have returns
ALTER TABLE sales ADD COLUMN IF NOT EXISTS returned BOOLEAN DEFAULT FALSE;

-- Update the sales_returns to properly track the original sale
-- Add a trigger or function to automatically mark sales as returned when a return is created

-- Grant permissions
GRANT ALL ON sales TO authenticated;
GRANT ALL ON sales TO anon;

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_sales_returned ON sales(returned) WHERE returned = true;
