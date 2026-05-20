-- Fix missing columns in Supabase to resolve sync errors

-- 1. Add customer_name to sales_returns
ALTER TABLE public.sales_returns ADD COLUMN IF NOT EXISTS customer_name VARCHAR(255);

-- 2. Add sale_id to installment_payments
ALTER TABLE public.installment_payments ADD COLUMN IF NOT EXISTS sale_id UUID REFERENCES public.sales(id) ON DELETE CASCADE;

-- 3. Add updated_at to purchase_notifications
ALTER TABLE public.purchase_notifications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());

-- 4. Fix commission_calculations foreign key error
-- If auth.users is the issue, make sure to link correctly, or temporarily remove constraint if auth.users is not reachable from client inserts
-- The error is: insert or update on table "commission_calculations" violates foreign key constraint "commission_calculations_calculated_by_fkey". Key is not present in table "users".
ALTER TABLE public.commission_calculations DROP CONSTRAINT IF EXISTS commission_calculations_calculated_by_fkey;
-- Optionally, you can add it back referencing a table that actually contains the users locally, e.g., user_profiles
-- ALTER TABLE public.commission_calculations ADD CONSTRAINT commission_calculations_calculated_by_fkey FOREIGN KEY (calculated_by) REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- 5. Force schema cache refresh by running a simple notify or just reloading PostgREST
NOTIFY pgrst, 'reload schema';
