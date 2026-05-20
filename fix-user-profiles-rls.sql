-- Completely reset user_profiles RLS policies
-- Disable RLS first
ALTER TABLE user_profiles DISABLE ROW LEVEL SECURITY;

-- Drop all policies
DROP POLICY IF EXISTS user_profiles_select_all ON user_profiles;
DROP POLICY IF EXISTS user_profiles_insert_all ON user_profiles;
DROP POLICY IF EXISTS user_profiles_update_all ON user_profiles;
DROP POLICY IF EXISTS user_profiles_select ON user_profiles;
DROP POLICY IF EXISTS allow_all_select ON user_profiles;
DROP POLICY IF EXISTS allow_anon_select ON user_profiles;
DROP POLICY IF EXISTS service_role_access ON user_profiles;
DROP POLICY IF EXISTS user_profiles_select_anon ON user_profiles;

-- Create simple select policy for all authenticated users
CREATE POLICY "user_profiles_read" ON user_profiles
    FOR SELECT TO authenticated
    USING (true);

-- Create select for anon
CREATE POLICY "user_profiles_read_anon" ON user_profiles
    FOR SELECT TO anon
    USING (true);

-- Enable RLS
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

SELECT 'Fixed user_profiles RLS' as status;