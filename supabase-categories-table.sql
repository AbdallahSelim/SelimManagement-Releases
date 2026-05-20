-- Create categories table for ERP System
CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

-- Create policy for authenticated users to read categories
CREATE POLICY "Enable read access for authenticated users" ON categories
    FOR SELECT
    TO authenticated
    USING (true);

-- Create policy for authenticated users to insert categories
CREATE POLICY "Enable insert for authenticated users" ON categories
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

-- Create policy for authenticated users to update categories
CREATE POLICY "Enable update for authenticated users" ON categories
    FOR UPDATE
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Create policy for authenticated users to delete categories
CREATE POLICY "Enable delete for authenticated users" ON categories
    FOR DELETE
    TO authenticated
    USING (true);

-- Create index for category name
CREATE INDEX IF NOT EXISTS idx_categories_name ON categories(name);

-- Insert some default categories
INSERT INTO categories (name, description) VALUES 
    ('Electronics', 'Electronic devices and gadgets'),
    ('Clothing', 'Apparel and fashion items'),
    ('Food & Beverages', 'Food products and drinks'),
    ('Home & Garden', 'Home improvement and garden supplies'),
    ('Sports', 'Sports equipment and accessories'),
    ('Books', 'Books and publications'),
    ('Health & Beauty', 'Health products and beauty items'),
    ('Toys', 'Toys and games'),
    ('Office Supplies', 'Office and school supplies'),
    ('Other', 'Miscellaneous items')
ON CONFLICT (name) DO NOTHING;
