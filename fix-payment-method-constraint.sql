-- Fix the sales payment method constraint to allow values from payment_methods table
-- This resolves the "sales_payment_method_check" constraint violation error

-- First, let's see what payment methods currently exist in the payment_methods table
-- We'll use this to update the constraint to allow all valid payment method names

-- Step 1: Create the validation function first (before any constraint operations)
CREATE OR REPLACE FUNCTION validate_payment_method(p_method VARCHAR)
RETURNS BOOLEAN AS $$
DECLARE
    v_exists BOOLEAN;
BEGIN
    -- Check if the payment method exists in payment_methods table (case-insensitive)
    SELECT EXISTS (
        SELECT 1 FROM payment_methods
        WHERE LOWER(name) = LOWER(p_method) AND is_active = true
    ) INTO v_exists;
    
    -- Also allow the legacy values for backward compatibility
    IF v_exists OR p_method IN ('cash', 'card', 'transfer', 'installment') THEN
        RETURN true;
    ELSE
        RETURN false;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Step 2: Grant execute permission on the function
GRANT EXECUTE ON FUNCTION validate_payment_method TO authenticated;

-- Step 3: Update any existing sales records with invalid payment methods
-- This will set them to 'cash' as a fallback - do this BEFORE adding the constraint
UPDATE sales
SET payment_method = 'cash'
WHERE payment_method IS NOT NULL
AND NOT validate_payment_method(payment_method);

-- Step 4: Drop the existing constraint (if it exists)
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;

-- Step 5: Add the new constraint using the function
ALTER TABLE sales
ADD CONSTRAINT sales_payment_method_check
CHECK (validate_payment_method(payment_method));

-- Step 6: Create a trigger to ensure payment method validation on insert/update
CREATE OR REPLACE FUNCTION validate_sales_payment_method()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.payment_method IS NOT NULL AND NOT validate_payment_method(NEW.payment_method) THEN
        RAISE EXCEPTION 'Invalid payment method: %. Valid payment methods are: cash, card, transfer, installment, or any active payment method from the payment_methods table', NEW.payment_method;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Step 7: Add the trigger
DROP TRIGGER IF EXISTS validate_sales_payment_method_trigger ON sales;
CREATE TRIGGER validate_sales_payment_method_trigger
BEFORE INSERT OR UPDATE ON sales
FOR EACH ROW EXECUTE FUNCTION validate_sales_payment_method();

-- Step 8: Update the frontend code to ensure proper payment method mapping
-- The frontend should map payment method names to lowercase for consistency
-- This script provides the database-side validation as a safety net

-- Display completion message
SELECT 'Payment method constraint fix completed successfully!' as status;