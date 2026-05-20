-- =============================================
-- SUPER ADMIN SETUP (Quick - works on existing DB)
-- =============================================

-- 1. Add is_hidden column if not exists
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN DEFAULT false;

-- 2. Create the super admin function
CREATE OR REPLACE FUNCTION create_super_admin_user(
    p_user_id UUID,
    p_name TEXT DEFAULT 'Super Admin',
    p_phone TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_role_id UUID;
    v_store_id UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user_id) THEN
        UPDATE user_roles 
        SET role = 'super_admin', 
            is_hidden = true,
            name = COALESCE(p_name, name),
            phone = COALESCE(p_phone, phone)
        WHERE user_id = p_user_id
        RETURNING id INTO v_role_id;
        RETURN v_role_id;
    END IF;

    SELECT id INTO v_store_id FROM stores WHERE is_default = true LIMIT 1;

    INSERT INTO user_roles (id, user_id, name, phone, role, is_active, is_hidden, store_id)
    VALUES (gen_random_uuid(), p_user_id, p_name, p_phone, 'super_admin', true, true, v_store_id)
    RETURNING id INTO v_role_id;

    RETURN v_role_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Run this AFTER creating the auth user via login:
-- SELECT create_super_admin_user(
--     (SELECT id FROM auth.users WHERE email = 'abdallah@erp.com' LIMIT 1),
--     'Abdallah Selim',
--     '+264814282407'
-- );
