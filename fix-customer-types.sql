-- Fix customer_type constraint - use a unique constraint name

-- Step 1: First update all customers to valid types BEFORE adding constraint
UPDATE customers SET customer_type = 'regular' 
WHERE customer_type IS NULL 
OR customer_type = '' 
OR customer_type NOT IN ('regular', 'vip', 'bad_payer', 'thief', 'transferred_to_collections');

-- Step 2: Drop all check constraints on customers table (try multiple possible names)
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_customer_type_check;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customer_type_check;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_customer_type_check_2;

-- Step 3: Add new constraint with a unique name
ALTER TABLE customers ADD CONSTRAINT customers_type_valid_check 
CHECK (customer_type IN ('regular', 'vip', 'bad_payer', 'thief', 'transferred_to_collections'));
