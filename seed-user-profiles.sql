-- Seed user_profiles with existing users from auth.users
-- This ensures all existing users have profiles

-- Insert profiles for users who don't have one yet
INSERT INTO public.user_profiles (id, email, full_name, role)
SELECT 
    au.id,
    au.email,
    COALESCE(au.raw_user_meta_data->>'full_name', au.email),
    COALESCE(au.raw_user_meta_data->>'role', 'user')
FROM auth.users au
LEFT JOIN public.user_profiles up ON au.id = up.id
WHERE up.id IS NULL;

-- Also fix orphaned stock_transfers reviewed_by values
UPDATE stock_transfers 
SET reviewed_by = NULL 
WHERE reviewed_by IS NOT NULL 
AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = stock_transfers.reviewed_by);

SELECT 'User profiles seeded successfully!' as status;
