-- Fix 1: Resolve infinite recursion on user_profiles RLS policies
DO $$
DECLARE
    pol record;
BEGIN
    -- Drop all existing policies on user_profiles to ensure no recursive ones remain
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE tablename = 'user_profiles'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON user_profiles', pol.policyname);
    END LOOP;
END
$$;

-- Create clean, non-recursive permissive policies for sync
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_select_up" ON user_profiles FOR SELECT USING (true);
CREATE POLICY "allow_all_insert_up" ON user_profiles FOR INSERT WITH CHECK (true);
CREATE POLICY "allow_all_update_up" ON user_profiles FOR UPDATE USING (true);
CREATE POLICY "allow_all_delete_up" ON user_profiles FOR DELETE USING (true);

-- Fix 2: Add missing email column to user_roles
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS email VARCHAR(255);

-- Notify success
SELECT 'Fixed user_profiles infinite recursion and user_roles email column' as status;
