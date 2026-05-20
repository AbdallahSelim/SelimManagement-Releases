-- =============================================
-- Add DELETE and UPDATE RLS Policies for Database Management
-- Required for reset functionality to work properly
-- =============================================

-- Installment Payments - DELETE
DROP POLICY IF EXISTS "installment_payments_delete_all" ON installment_payments;
CREATE POLICY "installment_payments_delete_all" ON installment_payments
    FOR DELETE TO authenticated USING (true);

-- Installments - DELETE  
DROP POLICY IF EXISTS "installments_delete_all" ON installments;
CREATE POLICY "installments_delete_all" ON installments
    FOR DELETE TO authenticated USING (true);

-- Sale Items - DELETE
DROP POLICY IF EXISTS "sale_items_delete_all" ON sale_items;
CREATE POLICY "sale_items_delete_all" ON sale_items
    FOR DELETE TO authenticated USING (true);

-- Sales - DELETE
DROP POLICY IF EXISTS "sales_delete_all" ON sales;
CREATE POLICY "sales_delete_all" ON sales
    FOR DELETE TO authenticated USING (true);

-- Purchase Items - DELETE
DROP POLICY IF EXISTS "purchase_items_delete_all" ON purchase_items;
CREATE POLICY "purchase_items_delete_all" ON purchase_items
    FOR DELETE TO authenticated USING (true);

-- Purchases - DELETE
DROP POLICY IF EXISTS "purchases_delete_all" ON purchases;
CREATE POLICY "purchases_delete_all" ON purchases
    FOR DELETE TO authenticated USING (true);

-- Expenses - DELETE
DROP POLICY IF EXISTS "expenses_delete_all" ON expenses;
CREATE POLICY "expenses_delete_all" ON expenses
    FOR DELETE TO authenticated USING (true);

-- Daily Cash - DELETE
DROP POLICY IF EXISTS "daily_cash_delete_all" ON daily_cash;
CREATE POLICY "daily_cash_delete_all" ON daily_cash
    FOR DELETE TO authenticated USING (true);

-- Product Stock - DELETE
DROP POLICY IF EXISTS "product_stock_delete_all" ON product_stock;
CREATE POLICY "product_stock_delete_all" ON product_stock
    FOR DELETE TO authenticated USING (true);

-- Product Stock - UPDATE (for resetting quantity to 0)
DROP POLICY IF EXISTS "product_stock_update_all" ON product_stock;
CREATE POLICY "product_stock_update_all" ON product_stock
    FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Sales Returns - DELETE
DROP POLICY IF EXISTS "sales_returns_delete_all" ON sales_returns;
CREATE POLICY "sales_returns_delete_all" ON sales_returns
    FOR DELETE TO authenticated USING (true);

-- Cash Handovers - DELETE
DROP POLICY IF EXISTS "cash_handovers_delete_all" ON cash_handovers;
CREATE POLICY "cash_handovers_delete_all" ON cash_handovers
    FOR DELETE TO authenticated USING (true);

-- Journal Entry Items - DELETE
DROP POLICY IF EXISTS "journal_entry_items_delete_all" ON journal_entry_items;
CREATE POLICY "journal_entry_items_delete_all" ON journal_entry_items
    FOR DELETE TO authenticated USING (true);

-- Journal Entries - DELETE
DROP POLICY IF EXISTS "journal_entries_delete_all" ON journal_entries;
CREATE POLICY "journal_entries_delete_all" ON journal_entries
    FOR DELETE TO authenticated USING (true);

-- Daily Reconciliation - DELETE
DROP POLICY IF EXISTS "daily_reconciliation_delete_all" ON daily_reconciliation;
CREATE POLICY "daily_reconciliation_delete_all" ON daily_reconciliation
    FOR DELETE TO authenticated USING (true);

-- Daily Collections - DELETE
DROP POLICY IF EXISTS "daily_collections_delete_all" ON daily_collections;
CREATE POLICY "daily_collections_delete_all" ON daily_collections
    FOR DELETE TO authenticated USING (true);

-- Reconciliation Records - DELETE
DROP POLICY IF EXISTS "reconciliation_records_delete_all" ON reconciliation_records;
CREATE POLICY "reconciliation_records_delete_all" ON reconciliation_records
    FOR DELETE TO authenticated USING (true);

-- Stock Transactions - DELETE
DROP POLICY IF EXISTS "stock_transactions_delete_all" ON stock_transactions;
CREATE POLICY "stock_transactions_delete_all" ON stock_transactions
    FOR DELETE TO authenticated USING (true);

-- Order Requests - DELETE
DROP POLICY IF EXISTS "order_requests_delete_all" ON order_requests;
CREATE POLICY "order_requests_delete_all" ON order_requests
    FOR DELETE TO authenticated USING (true);

SELECT 'All DELETE and UPDATE policies created successfully!' as status;
