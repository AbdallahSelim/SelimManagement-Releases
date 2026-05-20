-- Check if installments table exists and its structure
SELECT table_name, column_name, data_type 
FROM information_schema.columns 
WHERE table_schema = 'public' AND table_name = 'installments'
ORDER BY ordinal_position;

-- Check if there are any rows in installments
SELECT COUNT(*) as total_rows FROM installments;

-- Check if there's a next_due_date column
SELECT column_name 
FROM information_schema.columns 
WHERE table_name = 'installments' AND column_name = 'next_due_date';

-- Check sales table
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' AND table_name = 'sales';