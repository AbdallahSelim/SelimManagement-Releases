-- =============================================
-- Daily Reconciliation Report SQL Queries
-- Version: 1.0
-- Date: 2026-03-18
-- =============================================

-- =============================================
-- 1. MAIN REPORT QUERY
-- Returns executive summary with payment method breakdown
-- Parameters: $1=branch_id, $2=date_from, $3=date_to, $4=user_id
-- =============================================

CREATE OR REPLACE FUNCTION get_daily_reconciliation_report(
    p_branch_id UUID DEFAULT NULL,
    p_date_from DATE DEFAULT CURRENT_DATE,
    p_date_to DATE DEFAULT CURRENT_DATE,
    p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
    reconciliation_date DATE,
    branch_name VARCHAR,
    cashier_name VARCHAR,
    system_amount DECIMAL,
    actual_amount DECIMAL,
    difference DECIMAL,
    difference_percentage DECIMAL,
    overall_status VARCHAR,
    transaction_count INTEGER,
    
    -- Payment method breakdown
    system_cash DECIMAL,
    actual_cash DECIMAL,
    cash_difference DECIMAL,
    
    system_card DECIMAL,
    actual_card DECIMAL,
    card_difference DECIMAL,
    
    system_transfer DECIMAL,
    actual_transfer DECIMAL,
    transfer_difference DECIMAL,
    
    system_wallet DECIMAL,
    actual_wallet DECIMAL,
    wallet_difference DECIMAL,
    
    -- Approval
    prepared_by VARCHAR,
    prepared_at TIMESTAMPTZ,
    verified_by VARCHAR,
    verified_at TIMESTAMPTZ,
    approved_by VARCHAR,
    approved_at TIMESTAMPTZ,
    notes TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        rr.reconciliation_date,
        st.name_en AS branch_name,
        up.full_name AS cashier_name,
        
        -- Executive summary
        rr.system_total_collected AS system_amount,
        rr.actual_total_remitted AS actual_amount,
        rr.total_difference,
        rr.difference_percentage,
        rr.status AS overall_status,
        COALESCE(
            (SELECT COUNT(*) FROM sales s 
             WHERE s.store_id = rr.branch_id 
             AND DATE(s.created_at) = rr.reconciliation_date
             AND s.status != 'cancelled'), 0
        ) AS transaction_count,
        
        -- Cash breakdown
        rr.system_cash_sales AS system_cash,
        rr.actual_cash_remitted AS actual_cash,
        rr.cash_difference,
        
        -- Card breakdown
        rr.system_card_sales AS system_card,
        rr.actual_card_remitted AS actual_card,
        rr.card_difference,
        
        -- Transfer breakdown
        rr.system_transfer_sales AS system_transfer,
        rr.actual_transfer_remitted AS actual_transfer,
        rr.transfer_difference,
        
        -- Wallet breakdown (use transfer if not available)
        COALESCE(rr.system_transfer_sales, 0) AS system_wallet,
        COALESCE(rr.actual_transfer_remitted, 0) AS actual_wallet,
        COALESCE(rr.transfer_difference, 0) AS wallet_difference,
        
        -- Approval info
        up1.full_name AS prepared_by,
        rr.created_at AS prepared_at,
        up2.full_name AS verified_by,
        rr.verified_at,
        up3.full_name AS approved_by,
        rr.approved_at,
        rr.notes
        
    FROM reconciliation_records rr
    LEFT JOIN stores st ON st.id = rr.branch_id
    LEFT JOIN user_profiles up ON up.id = rr.cashier_id
    LEFT JOIN user_profiles up1 ON up1.id = rr.prepared_by
    LEFT JOIN user_profiles up2 ON up2.id = rr.verified_by
    LEFT JOIN user_profiles up3 ON up3.id = rr.approved_by
    
    WHERE 
        (p_branch_id IS NULL OR rr.branch_id = p_branch_id)
        AND rr.reconciliation_date BETWEEN p_date_from AND p_date_to
        AND (p_user_id IS NULL OR rr.cashier_id = p_user_id)
    
    ORDER BY rr.reconciliation_date DESC, st.name_en;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 2. TRANSACTION DETAIL QUERY
-- Returns individual transactions for a specific date/branch
-- Parameters: $1=branch_id, $2=date
-- =============================================

CREATE OR REPLACE FUNCTION get_reconciliation_transactions(
    p_branch_id UUID,
    p_date DATE
)
RETURNS TABLE (
    transaction_id UUID,
    invoice_number VARCHAR,
    transaction_time TIMESTAMP,
    payment_method VARCHAR,
    system_amount DECIMAL,
    actual_amount DECIMAL,
    difference DECIMAL,
    status VARCHAR,
    customer_name VARCHAR
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.id AS transaction_id,
        s.invoice_number,
        s.created_at AS transaction_time,
        s.payment_method,
        s.total_amount AS system_amount,
        s.paid_amount AS actual_amount,
        s.paid_amount - s.total_amount AS difference,
        CASE 
            WHEN s.paid_amount = s.total_amount THEN 'matched'
            WHEN s.paid_amount > s.total_amount THEN 'surplus'
            ELSE 'discrepancy'
        END AS status,
        s.customer_name
        
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
    
    ORDER BY s.created_at;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 3. VARIANCE ANALYSIS QUERY
-- Returns shortage and surplus transactions
-- Parameters: $1=branch_id, $2=date
-- =============================================

CREATE OR REPLACE FUNCTION get_variance_analysis(
    p_branch_id UUID,
    p_date DATE
)
RETURNS TABLE (
    variance_type VARCHAR,
    transaction_id UUID,
    invoice_number VARCHAR,
    payment_method VARCHAR,
    system_amount DECIMAL,
    actual_amount DECIMAL,
    variance_amount DECIMAL,
    transaction_time TIMESTAMP
) AS $$
BEGIN
    RETURN QUERY
    -- Shortages (actual < system)
    SELECT 
        'shortage'::VARCHAR AS variance_type,
        s.id AS transaction_id,
        s.invoice_number,
        s.payment_method,
        s.total_amount AS system_amount,
        s.paid_amount AS actual_amount,
        s.paid_amount - s.total_amount AS variance_amount,
        s.created_at AS transaction_time
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
        AND s.paid_amount < s.total_amount
    
    UNION ALL
    
    -- Surpluses (actual > system)
    SELECT 
        'surplus'::VARCHAR AS variance_type,
        s.id AS transaction_id,
        s.invoice_number,
        s.payment_method,
        s.total_amount AS system_amount,
        s.paid_amount AS actual_amount,
        s.paid_amount - s.total_amount AS variance_amount,
        s.created_at AS transaction_time
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
        AND s.paid_amount > s.total_amount
    
    ORDER BY variance_type, transaction_time;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 4. PAYMENT METHOD SUMMARY QUERY
-- Returns aggregated amounts by payment method
-- Parameters: $1=branch_id, $2=date
-- =============================================

CREATE OR REPLACE FUNCTION get_payment_method_summary(
    p_branch_id UUID,
    p_date DATE
)
RETURNS TABLE (
    payment_method VARCHAR,
    system_amount DECIMAL,
    transaction_count INTEGER,
    average_amount DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        UPPER(s.payment_method) AS payment_method,
        SUM(s.total_amount) AS system_amount,
        COUNT(*) AS transaction_count,
        AVG(s.total_amount) AS average_amount
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
    GROUP BY UPPER(s.payment_method)
    ORDER BY payment_method;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 5. APPROVAL WORKFLOW QUERY
-- Returns approval status for reconciliation
-- Parameters: $1=reconciliation_id
-- =============================================

CREATE OR REPLACE FUNCTION get_reconciliation_approval(
    p_reconciliation_id UUID
)
RETURNS TABLE (
    reconciliation_id UUID,
    status VARCHAR,
    
    prepared_by VARCHAR,
    prepared_by_role VARCHAR,
    prepared_at TIMESTAMPTZ,
    
    verified_by VARCHAR,
    verified_by_role VARCHAR,
    verified_at TIMESTAMPTZ,
    
    approved_by VARCHAR,
    approved_by_role VARCHAR,
    approved_at TIMESTAMPTZ,
    
    notes TEXT,
    rejection_reason TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        rr.id AS reconciliation_id,
        rr.status,
        
        up1.full_name AS prepared_by,
        up1.role AS prepared_by_role,
        rr.prepared_at,
        
        up2.full_name AS verified_by,
        up2.role AS verified_by_role,
        rr.verified_at,
        
        up3.full_name AS approved_by,
        up3.role AS approved_by_role,
        rr.approved_at,
        
        rr.notes,
        rr.rejection_reason
        
    FROM reconciliation_records rr
    LEFT JOIN user_profiles up1 ON up1.id = rr.prepared_by
    LEFT JOIN user_profiles up2 ON up2.id = rr.verified_by
    LEFT JOIN user_profiles up3 ON up3.id = rr.approved_by
    
    WHERE rr.id = p_reconciliation_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 6. CREATE RECONCILIATION RECORD
-- Inserts a new reconciliation record
-- =============================================

CREATE OR REPLACE FUNCTION create_reconciliation(
    p_branch_id UUID,
    p_reconciliation_date DATE,
    p_cashier_id UUID,
    p_system_cash_sales DECIMAL,
    p_system_card_sales DECIMAL,
    p_system_transfer_sales DECIMAL,
    p_system_wallet_sales DECIMAL,
    p_actual_cash_remitted DECIMAL,
    p_actual_card_remitted DECIMAL,
    p_actual_transfer_remitted DECIMAL,
    p_actual_wallet_remitted DECIMAL,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_record_id UUID;
    v_system_total DECIMAL;
    v_actual_total DECIMAL;
    v_total_difference DECIMAL;
    v_difference_percentage DECIMAL;
    v_status VARCHAR;
BEGIN
    -- Calculate totals
    v_system_total := COALESCE(p_system_cash_sales, 0) + 
                      COALESCE(p_system_card_sales, 0) + 
                      COALESCE(p_system_transfer_sales, 0) + 
                      COALESCE(p_system_wallet_sales, 0);
    
    v_actual_total := COALESCE(p_actual_cash_remitted, 0) + 
                      COALESCE(p_actual_card_remitted, 0) + 
                      COALESCE(p_actual_transfer_remitted, 0) + 
                      COALESCE(p_actual_wallet_remitted, 0);
    
    v_total_difference := v_actual_total - v_system_total;
    
    -- Calculate percentage
    IF v_system_total > 0 THEN
        v_difference_percentage := (v_total_difference / v_system_total) * 100;
    ELSE
        v_difference_percentage := 0;
    END IF;
    
    -- Determine status
    IF v_total_difference = 0 THEN
        v_status := 'reconciled';
    ELSIF ABS(v_difference_percentage) <= 0.01 THEN
        v_status := 'reconciled';
    ELSE
        v_status := 'discrepancy';
    END IF;
    
    -- Insert record
    INSERT INTO reconciliation_records (
        branch_id,
        reconciliation_date,
        cashier_id,
        prepared_by,
        prepared_at,
        
        system_cash_sales,
        system_card_sales,
        system_transfer_sales,
        system_wallet_sales,
        system_total_collected,
        
        actual_cash_remitted,
        actual_card_remitted,
        actual_transfer_remitted,
        actual_wallet_remitted,
        actual_total_remitted,
        
        cash_difference,
        card_difference,
        transfer_difference,
        wallet_difference,
        total_difference,
        difference_percentage,
        
        status,
        notes
    ) VALUES (
        p_branch_id,
        p_reconciliation_date,
        p_cashier_id,
        p_cashier_id,
        NOW(),
        
        p_system_cash_sales,
        p_system_card_sales,
        p_system_transfer_sales,
        p_system_wallet_sales,
        v_system_total,
        
        p_actual_cash_remitted,
        p_actual_card_remitted,
        p_actual_transfer_remitted,
        p_actual_wallet_remitted,
        v_actual_total,
        
        COALESCE(p_actual_cash_remitted, 0) - COALESCE(p_system_cash_sales, 0),
        COALESCE(p_actual_card_remitted, 0) - COALESCE(p_system_card_sales, 0),
        COALESCE(p_actual_transfer_remitted, 0) - COALESCE(p_system_transfer_sales, 0),
        COALESCE(p_actual_wallet_remitted, 0) - COALESCE(p_system_wallet_sales, 0),
        v_total_difference,
        v_difference_percentage,
        
        v_status,
        p_notes
    )
    ON CONFLICT (branch_id, reconciliation_date) 
    DO UPDATE SET
        system_cash_sales = EXCLUDED.system_cash_sales,
        system_card_sales = EXCLUDED.system_card_sales,
        system_transfer_sales = EXCLUDED.system_transfer_sales,
        system_wallet_sales = EXCLUDED.system_wallet_sales,
        system_total_collected = EXCLUDED.system_total_collected,
        actual_cash_remitted = EXCLUDED.actual_cash_remitted,
        actual_card_remitted = EXCLUDED.actual_card_remitted,
        actual_transfer_remitted = EXCLUDED.actual_transfer_remitted,
        actual_wallet_remitted = EXCLUDED.actual_wallet_remitted,
        actual_total_remitted = EXCLUDED.actual_total_remitted,
        cash_difference = EXCLUDED.cash_difference,
        card_difference = EXCLUDED.card_difference,
        transfer_difference = EXCLUDED.transfer_difference,
        wallet_difference = EXCLUDED.wallet_difference,
        total_difference = EXCLUDED.total_difference,
        difference_percentage = EXCLUDED.difference_percentage,
        status = EXCLUDED.status,
        notes = EXCLUDED.notes,
        updated_at = NOW()
    RETURNING id INTO v_record_id;
    
    RETURN v_record_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 7. APPROVE/VERIFY RECONCILIATION
-- Updates approval status
-- =============================================

CREATE OR REPLACE FUNCTION approve_reconciliation(
    p_reconciliation_id UUID,
    p_approver_id UUID,
    p_approval_level VARCHAR,
    p_notes TEXT DEFAULT NULL,
    p_rejection_reason TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
    v_current_status VARCHAR;
BEGIN
    -- Get current status
    SELECT status INTO v_current_status
    FROM reconciliation_records
    WHERE id = p_reconciliation_id;
    
    IF p_approval_level = 'verify' THEN
        UPDATE reconciliation_records SET
            verified_by = p_approver_id,
            verified_at = NOW(),
            status = CASE 
                WHEN v_current_status = 'discrepancy' THEN 'pending_review'
                ELSE 'reconciled'
            END,
            notes = COALESCE(p_notes, notes),
            updated_at = NOW()
        WHERE id = p_reconciliation_id;
        
    ELSIF p_approval_level = 'approve' THEN
        UPDATE reconciliation_records SET
            approved_by = p_approver_id,
            approved_at = NOW(),
            status = 'approved',
            notes = COALESCE(p_notes, notes),
            updated_at = NOW()
        WHERE id = p_reconciliation_id;
        
    ELSIF p_approval_level = 'reject' THEN
        UPDATE reconciliation_records SET
            verified_by = p_approver_id,
            verified_at = NOW(),
            status = 'pending',
            rejection_reason = p_rejection_reason,
            updated_at = NOW()
        WHERE id = p_reconciliation_id;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 8. DAILY RECONCILIATION VIEW
-- Pre-built view for common queries
-- =============================================

CREATE OR REPLACE VIEW v_daily_reconciliation AS
SELECT 
    rr.id,
    rr.reconciliation_date,
    st.name_en AS branch_name,
    st.id AS branch_id,
    up.full_name AS cashier_name,
    up.id AS cashier_id,
    
    -- System totals
    rr.system_total_collected AS system_amount,
    rr.system_cash_sales,
    rr.system_card_sales,
    rr.system_transfer_sales,
    rr.system_wallet_sales,
    
    -- Actual totals
    rr.actual_total_remitted AS actual_amount,
    rr.actual_cash_remitted,
    rr.actual_card_remitted,
    rr.actual_transfer_remitted,
    rr.actual_wallet_remitted,
    
    -- Differences
    rr.total_difference,
    rr.cash_difference,
    rr.card_difference,
    rr.transfer_difference,
    rr.wallet_difference,
    rr.difference_percentage,
    
    -- Status
    rr.status,
    
    -- Approval
    rr.prepared_at,
    rr.verified_at,
    rr.approved_at,
    rr.notes
    
FROM reconciliation_records rr
LEFT JOIN stores st ON st.id = rr.branch_id
LEFT JOIN user_profiles up ON up.id = rr.cashier_id;

-- =============================================
-- 9. ADD WALLET FIELDS TO EXISTING TABLE
-- Add missing wallet fields to reconciliation_records
-- =============================================

DO $$
BEGIN
    -- Add wallet fields if they don't exist
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'reconciliation_records' 
                   AND column_name = 'system_wallet_sales') THEN
        ALTER TABLE reconciliation_records ADD COLUMN system_wallet_sales DECIMAL(15,2) DEFAULT 0;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'reconciliation_records' 
                   AND column_name = 'actual_wallet_remitted') THEN
        ALTER TABLE reconciliation_records ADD COLUMN actual_wallet_remitted DECIMAL(15,2) DEFAULT 0;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'reconciliation_records' 
                   AND column_name = 'wallet_difference') THEN
        ALTER TABLE reconciliation_records ADD COLUMN wallet_difference DECIMAL(15,2) DEFAULT 0;
    END IF;
    
    -- Add approval fields if they don't exist
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'reconciliation_records' 
                   AND column_name = 'prepared_by') THEN
        ALTER TABLE reconciliation_records ADD COLUMN prepared_by UUID REFERENCES user_profiles(id);
        ALTER TABLE reconciliation_records ADD COLUMN prepared_at TIMESTAMPTZ;
        ALTER TABLE reconciliation_records ADD COLUMN verified_by UUID REFERENCES user_profiles(id);
        ALTER TABLE reconciliation_records ADD COLUMN verified_at TIMESTAMPTZ;
        ALTER TABLE reconciliation_records ADD COLUMN approved_by UUID REFERENCES user_profiles(id);
        ALTER TABLE reconciliation_records ADD COLUMN approved_at TIMESTAMPTZ;
        ALTER TABLE reconciliation_records ADD COLUMN rejection_reason TEXT;
    END IF;
END $$;

-- =============================================
-- 10. SAMPLE DATA INSERT
-- For testing the report
-- =============================================

INSERT INTO reconciliation_records (
    branch_id,
    reconciliation_date,
    cashier_id,
    system_cash_sales,
    system_card_sales,
    system_transfer_sales,
    system_wallet_sales,
    system_total_collected,
    actual_cash_remitted,
    actual_card_remitted,
    actual_transfer_remitted,
    actual_wallet_remitted,
    actual_total_remitted,
    cash_difference,
    card_difference,
    transfer_difference,
    wallet_difference,
    total_difference,
    difference_percentage,
    status,
    notes,
    prepared_by,
    prepared_at
)
SELECT 
    s.id,
    '2026-03-15',
    up.id,
    25430.00,
    12500.00,
    5800.00,
    1500.00,
    45230.00,
    25180.00,
    12500.00,
    5800.00,
    1500.00,
    44980.00,
    -250.00,
    0.00,
    0.00,
    0.00,
    -250.00,
    -0.55,
    'discrepancy',
    'Cash shortage under investigation',
    up.id,
    NOW()
FROM stores s, user_profiles up
WHERE s.name_en = 'Main Store'
LIMIT 1
ON CONFLICT (branch_id, reconciliation_date) DO NOTHING;

-- =============================================
-- END OF SQL QUERIES
-- =============================================

SELECT 'Daily Reconciliation Report Queries Created Successfully!' AS status;
