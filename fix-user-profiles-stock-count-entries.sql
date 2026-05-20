-- =============================================
-- Additional Fixes for user_profiles and stock_count_entries
-- =============================================

-- Fix user_profiles table - check if there's an issue with the table structure
-- First let's see if the table exists and what columns it has
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'user_profiles';

-- Check for foreign key constraints on user_profiles
SELECT
    tc.constraint_name,
    tc.table_name,
    kcu.column_name,
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
    ON tc.constraint_name = kcu.constraint_name
    AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
    ON ccu.constraint_name = tc.constraint_name
    AND ccu.table_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
AND tc.table_name = 'user_profiles';

-- The issue might be the broken FK to auth.users
-- Let's drop ALL constraints on user_profiles that reference auth.users
DO $$
DECLARE
    fk_record RECORD;
BEGIN
    FOR fk_record IN 
        SELECT constraint_name 
        FROM information_schema.table_constraints 
        WHERE constraint_type = 'FOREIGN KEY' 
        AND table_name = 'user_profiles'
    LOOP
        EXECUTE 'ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS ' || fk_record.constraint_name;
    END LOOP;
END $$;

-- Add missing columns if they don't exist
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS full_name VARCHAR(200);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- Enable RLS on user_profiles if not already enabled
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for user_profiles
DROP POLICY IF EXISTS "User profiles are viewable" ON user_profiles;
DROP POLICY IF EXISTS "User profiles are insertable" ON user_profiles;
DROP POLICY IF EXISTS "User profiles are updatable" ON user_profiles;

CREATE POLICY "User profiles are viewable" ON user_profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "User profiles are insertable" ON user_profiles FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "User profiles are updatable" ON user_profiles FOR UPDATE TO authenticated USING (true);

-- =============================================
-- Fix stock_count_entries table (newly discovered issue)
-- =============================================

-- Check if stock_count_entries table exists
SELECT EXISTS (
    SELECT FROM information_schema.tables 
    WHERE table_schema = 'public'
    AND table_name = 'stock_count_entries'
) as table_exists;

-- Add columns to stock_count_entries if they don't exist
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS session_id UUID;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS product_id UUID;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_quantity INTEGER DEFAULT 0;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS system_quantity INTEGER DEFAULT 0;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS variance INTEGER DEFAULT 0;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS counted_by UUID;
ALTER TABLE stock_count_entries ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- Clean up invalid references
UPDATE stock_count_entries SET session_id = NULL WHERE session_id IS NOT NULL AND session_id NOT IN (SELECT id FROM stock_count_sessions);
UPDATE stock_count_entries SET product_id = NULL WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);

-- Add foreign key constraints
ALTER TABLE stock_count_entries DROP CONSTRAINT IF EXISTS stock_count_entries_session_id_fkey;
ALTER TABLE stock_count_entries ADD CONSTRAINT stock_count_entries_session_id_fkey FOREIGN KEY (session_id) REFERENCES stock_count_sessions(id) ON DELETE CASCADE;

ALTER TABLE stock_count_entries DROP CONSTRAINT IF EXISTS stock_count_entries_product_id_fkey;
ALTER TABLE stock_count_entries ADD CONSTRAINT stock_count_entries_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;

-- Enable RLS
ALTER TABLE stock_count_entries ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
DROP POLICY IF EXISTS "Stock count entries are viewable" ON stock_count_entries;
DROP POLICY IF EXISTS "Stock count entries are insertable" ON stock_count_entries;
DROP POLICY IF EXISTS "Stock count entries are updatable" ON stock_count_entries;
DROP POLICY IF EXISTS "Stock count entries are deletable" ON stock_count_entries;

CREATE POLICY "Stock count entries are viewable" ON stock_count_entries FOR SELECT USING (true);
CREATE POLICY "Stock count entries are insertable" ON stock_count_entries FOR INSERT WITH CHECK (true);
CREATE POLICY "Stock count entries are updatable" ON stock_count_entries FOR UPDATE USING (true);
CREATE POLICY "Stock count entries are deletable" ON stock_count_entries FOR DELETE USING (true);

-- Add indexes
CREATE INDEX IF NOT EXISTS idx_stock_count_entries_session ON stock_count_entries(session_id);
CREATE INDEX IF NOT EXISTS idx_stock_count_entries_product ON stock_count_entries(product_id);

-- Final status
SELECT 'Additional fixes applied!' as status;
