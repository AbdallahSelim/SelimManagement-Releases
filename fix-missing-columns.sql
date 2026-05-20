-- =============================================
-- Fix Missing Columns in Customers and Other Tables
-- Run this in Supabase SQL Editor
-- =============================================

-- Add phone2 column to customers if it doesn't exist
ALTER TABLE customers ADD COLUMN IF NOT EXISTS phone2 VARCHAR(20);

-- Add missing columns to customers table
ALTER TABLE customers ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_type VARCHAR(20) DEFAULT 'regular';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE customers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- Add missing columns to products table
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id UUID;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock_level INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS max_stock_level INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS bulk_price DECIMAL(10,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_qty_for_discount INTEGER DEFAULT 1;

-- Add missing columns to stores table
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS last_cash_date DATE;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
ALTER TABLE stores ADD COLUMN IF NOT EXISTS store_category VARCHAR(50) DEFAULT 'main';

-- Add missing columns to sales table
ALTER TABLE sales ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS notes TEXT;

-- Add missing columns to purchases table
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'pending';
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50);
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS notes TEXT;

-- Add missing columns to user_profiles
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS role VARCHAR(20) DEFAULT 'user';
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- Ensure RLS is enabled on customers
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

-- Drop old policies if they exist
DROP POLICY IF EXISTS "Users can view customers" ON customers;
DROP POLICY IF EXISTS "Users can insert customers" ON customers;
DROP POLICY IF EXISTS "Users can update customers" ON customers;
DROP POLICY IF EXISTS "Anyone can view customers" ON customers;
DROP POLICY IF EXISTS "Anyone can insert customers" ON customers;
DROP POLICY IF EXISTS "Anyone can update customers" ON customers;

-- Create proper RLS policies for customers
CREATE POLICY "Customers view policy" ON customers
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Customers insert policy" ON customers
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Customers update policy" ON customers
    FOR UPDATE USING (auth.role() = 'authenticated');

-- Fix user_profiles RLS
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON user_profiles;
DROP POLICY IF EXISTS "Users can view all profiles" ON user_profiles;
DROP POLICY IF EXISTS "Service role can view all" ON user_profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON user_profiles;

CREATE POLICY "Users can view own profile" ON user_profiles
    FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can update own profile" ON user_profiles
    FOR UPDATE USING (auth.uid() = id);

-- Grant permissions
GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO authenticated, anon, service_role;

-- Refresh schema cache
NOTIFY pgrst, 'reload schema';

SELECT 'Missing columns and RLS policies fixed!' as status;