-- =============================================
-- SETUP INSTRUCTIONS FOR INITIAL ADMIN USER
-- Run this AFTER ERP_COMPLETE_SCHEMA.sql
-- =============================================

-- STEP 1: Create auth user via Supabase Dashboard
--   - Go to: Supabase Dashboard > Authentication > Users > Add User
--   - Email: abdo@selim.com
--   - Password: Abdo200910
--   - Click "Create User"
--
-- STEP 2: Copy the user's ID from auth.users (column: id)
--
-- STEP 3: Run this SQL with the actual user ID:
--
--   SELECT create_admin_user_role(
--     'YOUR-USER-ID-HERE'::UUID,
--     'Abdallah Selim',
--     NULL
--   );
--
-- STEP 4: Login with:
--   Email: abdo@selim.com
--   Password: Abdo200910
--   Role: Super Admin

-- =============================================
-- ALTERNATIVE: Direct INSERT (if function doesn't work)
-- =============================================

/*
After creating auth user in Dashboard, run:

INSERT INTO user_roles (id, user_id, name, phone, role, is_active, store_id)
SELECT
    gen_random_uuid(),
    'YOUR-USER-ID-HERE'::UUID,
    'Abdallah Selim',
    NULL,
    'super_admin',
    true,
    id
FROM stores
WHERE is_default = true
LIMIT 1;
*/

-- =============================================
-- VERIFICATION QUERIES
-- =============================================

-- Check user_roles table structure:
-- SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'user_roles';

-- Check admin user:
-- SELECT ur.*, s.name_en as store_name FROM user_roles ur LEFT JOIN stores s ON s.id = ur.store_id WHERE ur.role = 'super_admin';