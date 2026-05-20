-- Add foreign key relationship for stock_transactions.created_by to user_profiles
-- First, fix orphaned records where created_by doesn't exist in auth.users

-- Set created_by to NULL for records where the user no longer exists
UPDATE stock_transactions 
SET created_by = NULL 
WHERE created_by IS NOT NULL 
AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = stock_transactions.created_by);

-- Now drop and add foreign key (should work after fixing orphaned records)
ALTER TABLE public.stock_transactions DROP CONSTRAINT IF EXISTS fk_stock_transactions_created_by;
ALTER TABLE public.stock_transactions 
ADD CONSTRAINT fk_stock_transactions_created_by 
FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- Create index on created_by for better query performance
DROP INDEX IF EXISTS idx_stock_transactions_created_by;
CREATE INDEX idx_stock_transactions_created_by ON stock_transactions(created_by);

-- Grant select permission on user_profiles for authenticated users
GRANT SELECT ON public.user_profiles TO authenticated;

SELECT 'User tracking foreign key added successfully!' as status;
