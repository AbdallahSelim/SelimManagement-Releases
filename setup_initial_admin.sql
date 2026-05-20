-- =============================================
-- INITIAL ADMIN USER SETUP
-- Run this AFTER ERP_COMPLETE_SCHEMA.sql
-- =============================================

-- IMPORTANT: You need to create the auth user first via Supabase Dashboard
-- OR use the Supabase Admin API to create the user

-- Steps:
-- 1. Go to Supabase Dashboard > Authentication > Users
-- 2. Click "Add User" and fill in:
--    Email: abdo@selim.com
--    Password: Abdo200910
--    Phone: (optional)
-- 3. After creating the user, copy the USER_ID from the auth.users table
-- 4. Then run the INSERT statement below with that USER_ID

-- Replace 'YOUR_USER_ID_HERE' with the actual user ID from auth.users
-- The user ID looks like: 12345678-1234-1234-1234-123456789abc

-- INSERT ADMIN USER RECORD
-- Run this AFTER creating the auth user
/*
INSERT INTO user_roles (id, user_id, name, email, phone, role, is_super_admin, is_active, store_id)
SELECT
    gen_random_uuid(),
    'YOUR_USER_ID_HERE'::UUID,
    'Abdallah Selim',
    'abdo@selim.com',
    NULL,
    'super_admin',
    true,
    true,
    id
FROM stores
WHERE is_default = true
LIMIT 1;
*/

-- =============================================
-- ALTERNATIVE: Using Supabase Admin API (Node.js)
-- =============================================

/*
const { createClient } = require('@supabase/supabase-js');

const supabaseAdmin = createClient(
  'YOUR_SUPABASE_URL',
  'YOUR_SERVICE_ROLE_KEY'
);

async function setupAdminUser() {
  // 1. Create auth user
  const { data: authData, error: authError } = await supabaseAdmin.auth.signUp({
    email: 'abdo@selim.com',
    password: 'Abdo200910',
  });

  if (authError) throw authError;
  console.log('Auth user created:', authData.user.id);

  // 2. Get default store
  const { data: store } = await supabaseAdmin
    .from('stores')
    .select('id')
    .eq('is_default', true)
    .single();

  // 3. Create user_roles entry
  const { error: roleError } = await supabaseAdmin
    .from('user_roles')
    .insert({
      user_id: authData.user.id,
      name: 'Abdallah Selim',
      email: 'abdo@selim.com',
      role: 'super_admin',
      is_super_admin: true,
      is_active: true,
      store_id: store?.id
    });

  if (roleError) throw roleError;
  console.log('Admin user setup complete!');
}

setupAdminUser();
*/

-- =============================================
-- VERIFICATION QUERIES (run after setup)
-- =============================================

-- Check if admin was created:
-- SELECT ur.*, s.name_en as store_name
-- FROM user_roles ur
-- LEFT JOIN stores s ON s.id = ur.store_id
-- WHERE ur.is_super_admin = true;

-- =============================================
-- LOGIN CREDENTIALS
-- =============================================
-- Email: abdo@selim.com
-- Password: Abdo200910
-- Role: Super Admin