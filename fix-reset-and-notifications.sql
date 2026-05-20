-- =============================================
-- FIX 1: Create stock_notifications table (prevents "relation does not exist" error)
-- =============================================
CREATE TABLE IF NOT EXISTS stock_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
    notification_type VARCHAR(50) NOT NULL DEFAULT 'low_stock',
    message TEXT,
    is_read BOOLEAN DEFAULT false,
    is_resolved BOOLEAN DEFAULT false,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Grant permissions
ALTER TABLE stock_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all for authenticated" ON stock_notifications FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON stock_notifications FOR ALL TO anon USING (true) WITH CHECK (true);

-- =============================================
-- FIX 2: Updated reset_transaction_data function
-- Now includes: products, customers, stock_transfers, stock_counting, stores
-- =============================================
DROP FUNCTION IF EXISTS reset_transaction_data();

CREATE OR REPLACE FUNCTION reset_transaction_data()
RETURNS JSONB AS $$
DECLARE
    result JSONB;
BEGIN
    -- 1. Child/dependent tables first
    DELETE FROM installment_payments WHERE true;
    DELETE FROM sale_items WHERE true;
    DELETE FROM journal_entry_items WHERE true;
    DELETE FROM daily_collections WHERE true;
    DELETE FROM reconciliation_records WHERE true;
    DELETE FROM stock_transactions WHERE true;

    -- Handle tables that may or may not exist
    BEGIN DELETE FROM stock_transfer_items WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM stock_count_entries WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM order_request_items WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM purchase_items WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM stock_notifications WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;

    -- 2. Parent transaction tables
    DELETE FROM installments WHERE true;
    DELETE FROM sales WHERE true;
    BEGIN DELETE FROM purchases WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM sales_returns WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    DELETE FROM expenses WHERE true;
    BEGIN DELETE FROM daily_cash WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM cash_handovers WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM journal_entries WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM daily_reconciliation WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM stock_transfers WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM stock_count_sessions WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;
    BEGIN DELETE FROM order_requests WHERE true; EXCEPTION WHEN undefined_table THEN NULL; END;

    -- 3. Core data tables (Products, Customers, Stores)
    DELETE FROM product_stock WHERE true;
    DELETE FROM products WHERE true;
    DELETE FROM customers WHERE true;
    DELETE FROM stores WHERE true;

    -- 4. Re-insert a default store to keep system functional
    INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
    VALUES ('Main Store', 'main', 'REC', true);

    result := jsonb_build_object(
        'success', true,
        'message', 'Database fully reset: All transactions, products, customers, transfers, stock counts, and stores have been cleared.',
        'timestamp', NOW()::text
    );
    RETURN result;

EXCEPTION WHEN OTHERS THEN
    -- Fallback approach
    RETURN jsonb_build_object(
        'success', false,
        'error', 'Reset error: ' || SQLERRM
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant permissions
GRANT EXECUTE ON FUNCTION reset_transaction_data() TO authenticated;
GRANT EXECUTE ON FUNCTION reset_transaction_data() TO anon;
GRANT EXECUTE ON FUNCTION reset_transaction_data() TO service_role;

SELECT 'Database reset function updated and stock_notifications table created!' as status;
