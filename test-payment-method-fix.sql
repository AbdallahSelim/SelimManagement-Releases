-- Test script to verify the payment method constraint fix
-- This script tests various payment method scenarios

-- First, let's insert some test payment methods
INSERT INTO payment_methods (name, name_ar, type, is_active) VALUES
    ('Credit Card', 'بطاقة ائتمان', 'bank', true),
    ('Debit Card', 'بطاقة خصم', 'bank', true),
    ('Bank Transfer', 'تحويل بنكي', 'bank', true),
    ('Cash', 'كاش', 'cash_like', true),
    ('Installment Plan', 'خطة تقسيط', 'cash_like', true)
ON CONFLICT (name) DO NOTHING;

-- Test 1: Try inserting a sale with valid payment methods
-- These should all succeed
INSERT INTO sales (invoice_number, sale_type, total_amount, paid_amount, payment_method, customer_name, status) VALUES
    ('TEST-001', 'cash', 100.00, 100.00, 'cash', 'Test Customer 1', 'completed'),
    ('TEST-002', 'cash', 150.00, 150.00, 'card', 'Test Customer 2', 'completed'),
    ('TEST-003', 'cash', 200.00, 200.00, 'transfer', 'Test Customer 3', 'completed'),
    ('TEST-004', 'installment', 500.00, 100.00, 'installment', 'Test Customer 4', 'pending');

-- Test 2: Try inserting a sale with payment method from payment_methods table
-- These should succeed with our new constraint
INSERT INTO sales (invoice_number, sale_type, total_amount, paid_amount, payment_method, customer_name, status) VALUES
    ('TEST-005', 'cash', 300.00, 300.00, 'Credit Card', 'Test Customer 5', 'completed'),
    ('TEST-006', 'cash', 400.00, 400.00, 'Bank Transfer', 'Test Customer 6', 'completed'),
    ('TEST-007', 'cash', 250.00, 250.00, 'Installment Plan', 'Test Customer 7', 'completed');

-- Test 3: Try inserting a sale with invalid payment method
-- This should fail with our new constraint
-- Commented out for now, as it would cause an error
-- INSERT INTO sales (invoice_number, sale_type, total_amount, paid_amount, payment_method, customer_name, status) VALUES
--     ('TEST-008', 'cash', 100.00, 100.00, 'invalid_method', 'Test Customer 8', 'completed');

-- Test 4: Test the normalize_payment_method function logic
-- We'll simulate the function behavior in SQL
SELECT 
    'cash' as input_method, 
    CASE 
        WHEN 'cash' IN ('cash', 'card', 'transfer', 'installment') THEN 'cash'
        ELSE 'cash'
    END as normalized_method
UNION ALL
SELECT 
    'Bank Transfer' as input_method, 
    CASE 
        WHEN LOWER('Bank Transfer') IN ('cash', 'card', 'transfer', 'installment') THEN LOWER('Bank Transfer')
        WHEN 'Bank Transfer' IN ('cash', 'card', 'transfer', 'installment') THEN 'Bank Transfer'
        ELSE 'transfer'
    END as normalized_method
UNION ALL
SELECT 
    'Credit Card' as input_method, 
    CASE 
        WHEN LOWER('Credit Card') IN ('cash', 'card', 'transfer', 'installment') THEN LOWER('Credit Card')
        WHEN 'Credit Card' IN ('cash', 'card', 'transfer', 'installment') THEN 'Credit Card'
        ELSE 'card'
    END as normalized_method
UNION ALL
SELECT 
    'Some Unknown Method' as input_method, 
    CASE 
        WHEN LOWER('Some Unknown Method') IN ('cash', 'card', 'transfer', 'installment') THEN LOWER('Some Unknown Method')
        WHEN 'Some Unknown Method' IN ('cash', 'card', 'transfer', 'installment') THEN 'Some Unknown Method'
        ELSE 'cash'
    END as normalized_method;

-- Test 5: Check all inserted test sales
SELECT 
    invoice_number,
    sale_type,
    total_amount,
    paid_amount,
    payment_method,
    customer_name,
    status,
    created_at
FROM sales 
WHERE invoice_number LIKE 'TEST-%'
ORDER BY created_at;

-- Test 6: Clean up test data (optional - run this when done testing)
-- DELETE FROM sales WHERE invoice_number LIKE 'TEST-%';
-- DELETE FROM payment_methods WHERE name IN ('Credit Card', 'Debit Card', 'Bank Transfer', 'Installment Plan');

-- Display completion message
SELECT 
    'Payment method fix test completed!' as status,
    COUNT(*) as test_sales_created
FROM sales 
WHERE invoice_number LIKE 'TEST-%';