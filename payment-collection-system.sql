-- =============================================
-- Payment & Collection Tracking System
-- Comprehensive Financial Management
-- =============================================

-- 1. Payment Collections Table - Tracks all collections
DROP TABLE IF EXISTS payment_collections CASCADE;
CREATE TABLE payment_collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_date DATE NOT NULL DEFAULT CURRENT_DATE,
    collection_time TIME NOT NULL DEFAULT CURRENT_TIME,
    collection_type VARCHAR(50) NOT NULL CHECK (collection_type IN ('sale', 'installment', 'return', 'other')),
    reference_id UUID, -- Can be sale_id, installment_id, etc.
    reference_number VARCHAR(100),
    customer_id UUID REFERENCES customers(id),
    customer_name VARCHAR(200),
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(20) NOT NULL CHECK (payment_method IN ('cash', 'card', 'transfer', 'cheque', 'other')),
    bank_name VARCHAR(100),
    reference_number VARCHAR(100),
    store_id UUID REFERENCES stores(id),
    collected_by UUID NOT NULL, -- Employee who collected
    collector_name VARCHAR(200),
    status VARCHAR(20) CHECK (status IN ('pending', 'verified', 'discrepancy', 'returned')) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Cash Deposits Table - Tracks all cash deposits
DROP TABLE IF EXISTS cash_deposits CASCADE;
CREATE TABLE cash_deposits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deposit_date DATE NOT NULL DEFAULT CURRENT_DATE,
    deposit_time TIME NOT NULL DEFAULT CURRENT_TIME,
    deposit_type VARCHAR(50) NOT NULL CHECK (deposit_type IN ('bank', 'safe', 'withdrawal')),
    amount DECIMAL(12,2) NOT NULL,
    bank_name VARCHAR(100),
    account_number VARCHAR(50),
    reference_number VARCHAR(100),
    store_id UUID REFERENCES stores(id),
    deposited_by UUID NOT NULL,
    depositor_name VARCHAR(200),
    verified_by UUID,
    verifier_name VARCHAR(200),
    verification_date TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) CHECK (status IN ('pending', 'verified', 'rejected')) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Daily Financial Summary Table
DROP TABLE IF EXISTS daily_financial_summary CASCADE;
CREATE TABLE daily_financial_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    summary_date DATE NOT NULL UNIQUE,
    store_id UUID REFERENCES stores(id),
    
    -- Sales Summary
    total_sales_count INTEGER DEFAULT 0,
    total_sales_amount DECIMAL(12,2) DEFAULT 0,
    cash_sales_amount DECIMAL(12,2) DEFAULT 0,
    card_sales_amount DECIMAL(12,2) DEFAULT 0,
    transfer_sales_amount DECIMAL(12,2) DEFAULT 0,
    
    -- Collections Summary
    total_collections DECIMAL(12,2) DEFAULT 0,
    installment_collections DECIMAL(12,2) DEFAULT 0,
    sale_collections DECIMAL(12,2) DEFAULT 0,
    
    -- Expenses Summary
    total_expenses DECIMAL(12,2) DEFAULT 0,
    expense_count INTEGER DEFAULT 0,
    
    -- Purchases Summary
    total_purchases DECIMAL(12,2) DEFAULT 0,
    purchase_count INTEGER DEFAULT 0,
    
    -- Returns Summary
    total_returns DECIMAL(12,2) DEFAULT 0,
    return_count INTEGER DEFAULT 0,
    
    -- Cash Flow
    opening_cash DECIMAL(12,2) DEFAULT 0,
    expected_cash DECIMAL(12,2) DEFAULT 0,
    actual_cash DECIMAL(12,2) DEFAULT 0,
    cash_difference DECIMAL(12,2) DEFAULT 0,
    
    -- Employee Tracking
    created_by UUID,
    created_by_name VARCHAR(200),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Employee Collection Tracking - Tracks employee collections for accountability
DROP TABLE IF EXISTS employee_collections CASCADE;
CREATE TABLE employee_collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL,
    employee_name VARCHAR(200) NOT NULL,
    collection_date DATE NOT NULL DEFAULT CURRENT_DATE,
    
    -- Sales collections
    sales_cash DECIMAL(12,2) DEFAULT 0,
    sales_card DECIMAL(12,2) DEFAULT 0,
    sales_transfer DECIMAL(12,2) DEFAULT 0,
    sales_total DECIMAL(12,2) DEFAULT 0,
    
    -- Installment collections
    installment_cash DECIMAL(12,2) DEFAULT 0,
    installment_card DECIMAL(12,2) DEFAULT 0,
    installment_transfer DECIMAL(12,2) DEFAULT 0,
    installment_total DECIMAL(12,2) DEFAULT 0,
    
    -- Other collections
    other_collections DECIMAL(12,2) DEFAULT 0,
    total_collections DECIMAL(12,2) DEFAULT 0,
    
    -- Cash handling
    cash_received DECIMAL(12,2) DEFAULT 0,
    cash_deposited DECIMAL(12,2) DEFAULT 0,
    cash_difference DECIMAL(12,2) DEFAULT 0,
    
    -- Returns handled
    returns_count INTEGER DEFAULT 0,
    returns_amount DECIMAL(12,2) DEFAULT 0,
    
    store_id UUID REFERENCES stores(id),
    status VARCHAR(20) CHECK (status IN ('pending', 'verified', 'discrepancy')) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(employee_id, collection_date, store_id)
);

-- 5. Transaction Audit Log - For fraud detection
DROP TABLE IF EXISTS transaction_audit_log CASCADE;
CREATE TABLE transaction_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_type VARCHAR(50) NOT NULL,
    transaction_id UUID,
    reference_number VARCHAR(100),
    action VARCHAR(50) NOT NULL, -- created, updated, deleted, verified, cancelled
    old_values JSONB,
    new_values JSONB,
    user_id UUID NOT NULL,
    user_name VARCHAR(200) NOT NULL,
    ip_address INET,
    store_id UUID REFERENCES stores(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Discrepancy Reports - For theft/fraud detection
DROP TABLE IF EXISTS discrepancy_reports CASCADE;
CREATE TABLE discrepancy_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_date DATE NOT NULL DEFAULT CURRENT_DATE,
    report_type VARCHAR(50) NOT NULL CHECK (report_type IN ('cash_shortage', 'cash_surplus', 'unverified_transaction', 'missing_collection', 'duplicate_transaction')),
    severity VARCHAR(20) CHECK (severity IN ('low', 'medium', 'high', 'critical')) DEFAULT 'medium',
    
    -- Related transaction
    transaction_type VARCHAR(50),
    transaction_id UUID,
    reference_number VARCHAR(100),
    
    -- Details
    expected_amount DECIMAL(12,2),
    actual_amount DECIMAL(12,2),
    difference_amount DECIMAL(12,2) DEFAULT 0,
    
    -- Employee involved
    employee_id UUID,
    employee_name VARCHAR(200),
    
    -- Investigation
    investigation_status VARCHAR(20) CHECK (investigation_status IN ('open', 'investigating', 'resolved', 'dismissed')) DEFAULT 'open',
    investigation_notes TEXT,
    resolved_by UUID,
    resolver_name VARCHAR(200),
    resolution_date TIMESTAMP WITH TIME ZONE,
    
    store_id UUID REFERENCES stores(id),
    created_by UUID,
    created_by_name VARCHAR(200),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 7. Collection Targets - For tracking collection goals
DROP TABLE IF EXISTS collection_targets CASCADE;
CREATE TABLE collection_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_type VARCHAR(50) NOT NULL CHECK (target_type IN ('daily', 'weekly', 'monthly')),
    target_date DATE NOT NULL,
    target_amount DECIMAL(12,2) NOT NULL,
    achieved_amount DECIMAL(12,2) DEFAULT 0,
    employee_id UUID REFERENCES customers(id), -- Can be employee or team
    store_id UUID REFERENCES stores(id),
    status VARCHAR(20) CHECK (status IN ('active', 'completed', 'failed')) DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- Functions
-- =============================================

-- Function to calculate daily financial summary
CREATE OR REPLACE FUNCTION calculate_daily_summary(p_date DATE, p_store_id UUID DEFAULT NULL)
RETURNS void AS $$
DECLARE
    v_summary daily_financial_summary%ROWTYPE;
    v_sales_total DECIMAL(12,2) := 0;
    v_expenses_total DECIMAL(12,2) := 0;
    v_collections_total DECIMAL(12,2) := 0;
    v_purchases_total DECIMAL(12,2) := 0;
    v_returns_total DECIMAL(12,2) := 0;
BEGIN
    -- Sales Summary
    SELECT 
        COALESCE(COUNT(*), 0),
        COALESCE(SUM(total_amount), 0),
        COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN payment_method = 'transfer' THEN total_amount ELSE 0 END), 0)
    INTO v_sales_total, v_summary.total_sales_amount, v_summary.cash_sales_amount, 
         v_summary.card_sales_amount, v_summary.transfer_sales_amount
    FROM sales 
    WHERE DATE(created_at) = p_date 
    AND (p_store_id IS NULL OR store_id = p_store_id);
    
    v_summary.total_sales_count := v_sales_total;
    
    -- Collections from payment_collections
    SELECT COALESCE(SUM(amount), 0)
    INTO v_summary.total_collections
    FROM payment_collections
    WHERE collection_date = p_date
    AND (p_store_id IS NULL OR store_id = p_store_id);
    
    -- Expenses
    SELECT 
        COALESCE(COUNT(*), 0),
        COALESCE(SUM(amount), 0)
    INTO v_summary.expense_count, v_summary.total_expenses
    FROM expenses
    WHERE expense_date = p_date
    AND (p_store_id IS NULL OR store_id = p_store_id)
    AND status = 'approved';
    
    -- Purchases
    SELECT 
        COALESCE(COUNT(*), 0),
        COALESCE(SUM(total_amount), 0)
    INTO v_summary.purchase_count, v_summary.total_purchases
    FROM purchases
    WHERE DATE(created_at) = p_date
    AND (p_store_id IS NULL OR store_id = p_store_id);
    
    -- Returns
    SELECT COALESCE(SUM(total_amount), 0)
    INTO v_summary.total_returns
    FROM sales
    WHERE DATE(created_at) = p_date
    AND status = 'refunded'
    AND (p_store_id IS NULL OR store_id = p_store_id);
    
    -- Insert or update summary
    INSERT INTO daily_financial_summary (
        summary_date, store_id, total_sales_count, total_sales_amount,
        cash_sales_amount, card_sales_amount, transfer_sales_amount,
        total_collections, total_expenses, expense_count,
        total_purchases, purchase_count, total_returns, return_count,
        created_at
    ) VALUES (
        p_date, p_store_id, v_summary.total_sales_count, v_summary.total_sales_amount,
        v_summary.cash_sales_amount, v_summary.card_sales_amount, v_summary.transfer_sales_amount,
        v_summary.total_collections, v_summary.total_expenses, v_summary.expense_count,
        v_summary.total_purchases, v_summary.purchase_count, v_summary.total_returns, v_summary.return_count,
        NOW()
    )
    ON CONFLICT (summary_date, store_id) DO UPDATE SET
        total_sales_count = EXCLUDED.total_sales_count,
        total_sales_amount = EXCLUDED.total_sales_amount,
        cash_sales_amount = EXCLUDED.cash_sales_amount,
        card_sales_amount = EXCLUDED.card_sales_amount,
        transfer_sales_amount = EXCLUDED.transfer_sales_amount,
        total_collections = EXCLUDED.total_collections,
        total_expenses = EXCLUDED.total_expenses,
        expense_count = EXCLUDED.expense_count,
        total_purchases = EXCLUDED.total_purchases,
        purchase_count = EXCLUDED.purchase_count,
        total_returns = EXCLUDED.total_returns,
        updated_at = NOW();
END;
$$ LANGUAGE plpgsql;

-- Function to detect discrepancies (fraud/theft detection)
CREATE OR REPLACE FUNCTION detect_discrepancies(p_date DATE, p_store_id UUID DEFAULT NULL)
RETURNS void AS $$
DECLARE
    v_record RECORD;
    v_difference DECIMAL(12,2);
BEGIN
    -- Check for sales without corresponding collections
    FOR v_record IN
        SELECT s.id, s.invoice_number, s.total_amount, s.paid_amount, s.created_by
        FROM sales s
        WHERE DATE(s.created_at) = p_date
        AND s.payment_method = 'cash'
        AND (p_store_id IS NULL OR s.store_id = p_store_id)
    LOOP
        -- Calculate expected vs actual
        v_difference := v_record.total_amount - v_record.paid_amount;
        
        IF ABS(v_difference) > 100 THEN -- Threshold for discrepancy
            INSERT INTO discrepancy_reports (
                report_date, report_type, severity, transaction_type, transaction_id,
                reference_number, expected_amount, actual_amount, difference_amount,
                employee_id, store_id, created_at
            ) VALUES (
                p_date, 'cash_shortage', 'medium', 'sale', v_record.id,
                v_record.invoice_number, v_record.total_amount, v_record.paid_amount,
                v_difference, v_record.created_by, p_store_id, NOW()
            );
        END IF;
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Function to create audit log entry
CREATE OR REPLACE FUNCTION create_audit_log(
    p_transaction_type VARCHAR,
    p_transaction_id UUID,
    p_reference_number VARCHAR,
    p_action VARCHAR,
    p_old_values JSONB DEFAULT NULL,
    p_new_values JSONB DEFAULT NULL
)
RETURNS void AS $$
DECLARE
    v_user_id UUID;
    v_user_name VARCHAR(200);
BEGIN
    -- Get current user (would need to be passed as parameter in real implementation)
    -- This is a placeholder - actual implementation would use auth context
    INSERT INTO transaction_audit_log (
        transaction_type, transaction_id, reference_number, action,
        old_values, new_values, user_id, user_name, created_at
    ) VALUES (
        p_transaction_type, p_transaction_id, p_reference_number, p_action,
        p_old_values, p_new_values, NULL, 'System', NOW()
    );
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Views for Reports
-- =============================================

-- View: Financial Summary by Date Range
CREATE OR REPLACE VIEW financial_summary_by_date AS
SELECT 
    dfs.summary_date,
    dfs.store_id,
    s.name_en as store_name,
    dfs.total_sales_count,
    dfs.total_sales_amount,
    dfs.cash_sales_amount,
    dfs.card_sales_amount,
    dfs.transfer_sales_amount,
    dfs.total_collections,
    dfs.total_expenses,
    fs.total_purchases,
    (dfs.total_sales_amount + dfs.total_collections - dfs.total_expenses - COALESCE(fs.total_purchases, 0)) as net_position
FROM daily_financial_summary dfs
LEFT JOIN stores s ON s.id = dfs.store_id
LEFT JOIN (
    SELECT summary_date, store_id, SUM(total_purchases) as total_purchases
    FROM daily_financial_summary
    GROUP BY summary_date, store_id
) fs ON fs.summary_date = dfs.summary_date AND fs.store_id = dfs.store_id
ORDER BY dfs.summary_date DESC;

-- View: Employee Collection Report
CREATE OR REPLACE VIEW employee_collection_report AS
SELECT 
    employee_id,
    employee_name,
    collection_date,
    store_id,
    SUM(sales_cash + sales_card + sales_transfer + installment_cash + installment_card + installment_transfer + other_collections) as total_collected,
    SUM(cash_received - cash_deposited) as cash_difference,
    status,
    created_at
FROM employee_collections
GROUP BY employee_id, employee_name, collection_date, store_id, status, created_at;

-- View: Discrepancy Report Summary
CREATE OR REPLACE VIEW discrepancy_summary AS
SELECT 
    report_date,
    report_type,
    severity,
    COUNT(*) as count,
    SUM(difference_amount) as total_difference,
    SUM(CASE WHEN investigation_status = 'open' THEN 1 ELSE 0 END) as open_count,
    SUM(CASE WHEN investigation_status = 'resolved' THEN 1 ELSE 0 END) as resolved_count
FROM discrepancy_reports
GROUP BY report_date, report_type, severity;

-- =============================================
-- Row Level Security
-- =============================================

ALTER TABLE payment_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_financial_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE discrepancy_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_targets ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Payment collections are viewable" ON payment_collections FOR SELECT TO authenticated USING (true);
CREATE POLICY "Payment collections are insertable" ON payment_collections FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Payment collections are updatable" ON payment_collections FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Cash deposits are viewable" ON cash_deposits FOR SELECT TO authenticated USING (true);
CREATE POLICY "Cash deposits are insertable" ON cash_deposits FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Cash deposits are updatable" ON cash_deposits FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Daily financial summary is viewable" ON daily_financial_summary FOR SELECT TO authenticated USING (true);
CREATE POLICY "Daily financial summary is insertable" ON daily_financial_summary FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Daily financial summary is updatable" ON daily_financial_summary FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Employee collections are viewable" ON employee_collections FOR SELECT TO authenticated USING (true);
CREATE POLICY "Employee collections are insertable" ON employee_collections FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Employee collections are updatable" ON employee_collections FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Transaction audit log is viewable" ON transaction_audit_log FOR SELECT TO authenticated USING (true);
CREATE POLICY "Transaction audit log is insertable" ON transaction_audit_log FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Discrepancy reports are viewable" ON discrepancy_reports FOR SELECT TO authenticated USING (true);
CREATE POLICY "Discrepancy reports are insertable" ON discrepancy_reports FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Discrepancy reports are updatable" ON discrepancy_reports FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Collection targets are viewable" ON collection_targets FOR SELECT TO authenticated USING (true);
CREATE POLICY "Collection targets are insertable" ON collection_targets FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Collection targets are updatable" ON collection_targets FOR UPDATE TO authenticated USING (true);

-- =============================================
-- Grant Permissions
-- =============================================

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- =============================================
-- Comments
-- =============================================

COMMENT ON TABLE payment_collections IS 'Tracks all payment collections for accountability';
COMMENT ON TABLE cash_deposits IS 'Tracks cash deposits to bank or safe';
COMMENT ON TABLE daily_financial_summary IS 'Daily financial summary for reporting';
COMMENT ON TABLE employee_collections IS 'Employee collection tracking for fraud prevention';
COMMENT ON TABLE transaction_audit_log IS 'Audit log for all transactions';
COMMENT ON TABLE discrepancy_reports IS 'Reports for discrepancies and fraud detection';
COMMENT ON TABLE collection_targets IS 'Collection targets and goals';

SELECT 'Payment and Collection System Setup Completed!' as status;