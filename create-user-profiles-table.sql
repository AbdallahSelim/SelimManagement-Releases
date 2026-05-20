-- Create user_profiles table to fix "relation user_profiles does not exist" error

-- Create the user_profiles table (IF NOT EXISTS handles existing tables)
CREATE TABLE IF NOT EXISTS public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    full_name TEXT,
    role TEXT DEFAULT 'user',
    store_id UUID REFERENCES public.stores(id),
    phone TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Create policy to allow users to read their own profile
DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
CREATE POLICY "Users can view own profile" ON public.user_profiles
    FOR SELECT USING (auth.uid() = id);

-- Create policy to allow users to update their own profile
DROP POLICY IF EXISTS "Users can update own profile" ON public.user_profiles;
CREATE POLICY "Users can update own profile" ON public.user_profiles
    FOR UPDATE USING (auth.uid() = id);

-- Create policy to allow admins to do everything
DROP POLICY IF EXISTS "Admins can do everything" ON public.user_profiles;
CREATE POLICY "Admins can do everything" ON public.user_profiles
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- Create a function to automatically create user profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.user_profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        NEW.raw_user_meta_data->>'full_name',
        COALESCE(NEW.raw_user_meta_data->>'role', 'user')
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger to call function on user signup
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Grant permissions
GRANT ALL ON public.user_profiles TO authenticated;
GRANT ALL ON public.user_profiles TO anon;

-- Add reviewed_by column to stock_transfers (drop first if exists, then add)
ALTER TABLE public.stock_transfers DROP COLUMN IF EXISTS reviewed_by;
ALTER TABLE public.stock_transfers ADD COLUMN reviewed_by UUID;

-- Add foreign key (drop first if exists, then add)
ALTER TABLE public.stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_reviewed_by_fkey;
ALTER TABLE public.stock_transfers 
    ADD CONSTRAINT stock_transfers_reviewed_by_fkey 
    FOREIGN KEY (reviewed_by) REFERENCES public.user_profiles(id) 
    ON DELETE SET NULL;

COMMENT ON TABLE public.user_profiles IS 'Extended user profile information linked to auth.users';

SELECT 'user_profiles table created successfully!' as status;
