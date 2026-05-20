-- =============================================
-- Add Foreign Key Constraints for Sales Returns
-- Fixes 400 Bad Request errors for joins
-- =============================================

-- Add foreign key for sales_returns.sale_id if not exists
DO $$
BEGIN
    -- Drop existing FK if it exists with different name
    ALTER TABLE sales_returns DROP CONSTRAINT IF EXISTS sales_returns_sale_id_fkey;
    
    -- Add the FK constraint
    ALTER TABLE sales_returns 
    ADD CONSTRAINT sales_returns_sale_id_fkey 
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE;
END $$;

-- Verify the constraint was added
SELECT 
    tc.constraint_name, 
    tc.table_name, 
    kcu.column_name,
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints AS tc 
JOIN information_schema.key_column_usage AS kcu
    ON tc.constraint_name = kcu.constraint_name
    AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
    ON ccu.constraint_name = tc.constraint_name
    AND ccu.table_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY' 
AND tc.table_name = 'sales_returns';
