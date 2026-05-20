-- =============================================
-- SUPER ADMIN USER SETUP SCRIPT
-- Creates the Super Admin user in Supabase Auth
-- and assigns Super Admin role in user_roles
-- =============================================

-- IMPORTANT: Run this AFTER creating the schema (ERP_COMPLETE_SCHEMA.sql)
-- You need to run this in your Supabase SQL Editor

-- Step 1: First, create the user in Supabase Auth via the Management API
-- OR sign up through the app, then run the SQL below.

-- Step 2: After the user is created in Auth, add their role:
-- Replace 'USER_UUID_HERE' with the actual user ID from Supabase Auth
-- Or use the function to create the role:

-- Method A: If the user already exists in auth.users
SELECT create_super_admin_user(
    (SELECT id FROM auth.users WHERE email = 'abdallah@erp.com' LIMIT 1),
    'Abdallah Selim',
    '+264814282407'
);

-- Method B: If you know the user UUID directly
-- SELECT create_super_admin_user(
--     'USER_UUID_HERE',  -- Replace with actual UUID
--     'Abdallah Selim',
--     '+264814282407'
-- );

-- Verify the super admin was created
SELECT ur.name, ur.role, ur.is_hidden, ur.is_active 
FROM user_roles ur 
WHERE ur.role = 'super_admin';

-- =============================================
-- MANUAL SETUP (if functions aren't available):
-- 1. Sign up user abdallah@erp.com with password Abdo200910
--    via the app login page (it will create auth.users entry)
-- 2. Get the user UUID from Supabase Auth > Users
-- 3. Run:
--    INSERT INTO user_roles (user_id, name, role, is_active, is_hidden)
--    VALUES ('USER_UUID', 'Abdallah Selim', 'super_admin', true, true);
-- =============================================
