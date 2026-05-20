-- =============================================
-- FIX RLS AND ADD MISSING COLUMNS
-- =============================================

-- Fix products table - add missing columns if needed
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS store_price NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS field_price NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- Add missing columns to sales
ALTER TABLE sales ADD COLUMN IF NOT EXISTS invoice_number TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS store_id UUID;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS remaining_amount NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS date TIMESTAMP WITH TIME ZONE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS sale_type TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;

-- Add missing columns to sales_items if exists
ALTER TABLE sales_items ADD COLUMN IF NOT EXISTS store_id UUID;
ALTER TABLE sales_items ADD COLUMN IF NOT EXISTS barcode TEXT;
ALTER TABLE sales_items ADD COLUMN IF NOT EXISTS quantity INTEGER;
ALTER TABLE sales_items ADD COLUMN IF NOT EXISTS unit_price NUMERIC(10, 2);
ALTER TABLE sales_items ADD COLUMN IF NOT EXISTS cost_price NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE sales_items ADD COLUMN IF NOT EXISTS total_price NUMERIC(10, 2);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date);
CREATE INDEX IF NOT EXISTS idx_sales_store_id ON sales(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_items_store_id ON sales_items(store_id);

-- Insert default customers
INSERT INTO customers (name, email, phone) VALUES 
    ('Cash Customer', 'cash@pos.com', '0000000000'),
    ('Walk-in Customer', 'walkin@pos.com', '0000000001')
ON CONFLICT DO NOTHING;

-- Create decrement_stock function (replace if exists)
DROP FUNCTION IF EXISTS decrement_stock(UUID, UUID, INTEGER);
CREATE FUNCTION decrement_stock(p_product_id UUID, p_store_id UUID, p_quantity INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS '
BEGIN
    UPDATE products
    SET stock_quantity = stock_quantity - p_quantity
    WHERE id = p_product_id AND stock_quantity >= p_quantity;
END;
';

GRANT EXECUTE ON FUNCTION decrement_stock TO authenticated;
GRANT EXECUTE ON FUNCTION decrement_stock TO anon;

-- Grant table permissions
GRANT ALL ON sales TO authenticated;
GRANT ALL ON sales_items TO authenticated;
GRANT ALL ON customers TO authenticated;
GRANT ALL ON installments TO authenticated;
GRANT ALL ON products TO authenticated;
