-- =============================================
-- FIX: Add missing columns to user_roles table
-- Run this to fix the user_roles table
-- =============================================

-- Add missing columns if they don't exist
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS email VARCHAR(100);
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false;

-- Verify the columns were added
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'user_roles'
ORDER BY ordinal_position;

-- Now you can run the admin setup:
/*
SELECT create_admin_user_role(
  'c87fcec6-7737-4240-a2a2-995cb60bc2ed'::UUID,
  'Abdallah Selim',
  'abdo@selim.com',
  NULL
);
*/