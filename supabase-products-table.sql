-- Create products table for ERP System
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    name_ar TEXT,
    category TEXT,
    barcode TEXT UNIQUE,
    sku TEXT,
    description TEXT,
    image_url TEXT,
    min_stock_alert INTEGER DEFAULT 5,
    is_active BOOLEAN DEFAULT true,
    purchase_price NUMERIC(10, 2) DEFAULT 0,
    store_price NUMERIC(10, 2) DEFAULT 0,
    field_price NUMERIC(10, 2) DEFAULT 0,
    is_on_sale BOOLEAN DEFAULT false,
    sale_price NUMERIC(10, 2) DEFAULT 0,
    bulk_price NUMERIC(10, 2) DEFAULT 0,
    min_qty_for_discount INTEGER DEFAULT 1,
    stock_quantity INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- Create policy for authenticated users to read products
CREATE POLICY "Enable read access for authenticated users" ON products
    FOR SELECT
    TO authenticated
    USING (true);

-- Create policy for authenticated users to insert products
CREATE POLICY "Enable insert for authenticated users" ON products
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

-- Create policy for authenticated users to update products
CREATE POLICY "Enable update for authenticated users" ON products
    FOR UPDATE
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Create policy for authenticated users to delete products
CREATE POLICY "Enable delete for authenticated users" ON products
    FOR DELETE
    TO authenticated
    USING (true);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create trigger to update updated_at on product updates
CREATE TRIGGER update_products_updated_at BEFORE UPDATE ON products
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
