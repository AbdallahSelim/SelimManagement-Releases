-- =============================================
-- Enhanced Accounting System Schema (Complete with All Requirements)
-- Multi-Tenant ERP & Accounting Software
-- =============================================

-- =============================================
-- IMPORTANT: Run these DROP statements carefully
-- They will delete existing data - backup first!
-- =============================================

-- Drop existing tables in correct order (respecting foreign keys)
DROP TABLE IF EXISTS daily_collections CASCADE;
DROP TABLE IF EXISTS reconciliation_records CASCADE;
DROP TABLE IF EXISTS audit_log CASCADE;
DROP TABLE IF EXISTS journal_entry_lines CASCADE;
DROP TABLE IF EXISTS journal_entries CASCADE;
DROP TABLE IF EXISTS journal_entry_items CASCADE; -- Alias for compatibility
DROP TABLE IF EXISTS accounts CASCADE;
DROP TABLE IF EXISTS chart_of_accounts CASCADE;
DROP TABLE IF EXISTS payment_methods CASCADE;
DROP TABLE IF EXISTS cash_surplus CASCADE;
DROP TABLE IF EXISTS daily_reconciliation CASCADE;
DROP TABLE IF EXISTS financial_audit_trail CASCADE;
DROP TABLE IF EXISTS accounting_periods CASCADE;
DROP TABLE IF EXISTS fiscal_years CASCADE;
DROP TABLE IF EXISTS tax_rates CASCADE;
DROP TABLE IF EXISTS tax_transactions CASCADE;
DROP TABLE IF EXISTS currency_rates CASCADE;
DROP TABLE IF EXISTS currencies CASCADE;

-- Drop sequences
DROP SEQUENCE IF EXISTS journal_entries_seq;

-- =============================================
-- SECTION 1: CORE ACCOUNTING TABLES
-- =============================================

-- =============================================
-- 1. Fiscal Years Table
-- Manages fiscal year periods for accounting
-- =============================================
CREATE TABLE fiscal_years (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year INTEGER NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active BOOLEAN DEFAULT false,
    is_closed BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(year)
);

COMMENT ON TABLE fiscal_years IS 'Stores fiscal year periods for financial reporting';

-- =============================================
-- 2. Accounting Periods Table
-- Monthly/quarterly periods within fiscal years
-- =============================================
CREATE TABLE accounting_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fiscal_year_id UUID REFERENCES fiscal_years(id) ON DELETE CASCADE,
    period_name VARCHAR(50) NOT NULL,
    period_number INTEGER NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_closed BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(fiscal_year_id, period_number)
);

COMMENT ON TABLE accounting_periods IS 'Monthly or quarterly accounting periods within fiscal years';

-- =============================================
-- 3. Currencies Table
-- Multi-currency support
-- =============================================
CREATE TABLE currencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(3) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    symbol VARCHAR(10) NOT NULL,
    is_default BOOLEAN DEFAULT false,
    exchange_rate DECIMAL(12,6) DEFAULT 1.000000,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

COMMENT ON TABLE currencies IS 'Currency definitions for multi-currency transactions';

-- =============================================
-- 4. Currency Rates Table
-- Exchange rate history
-- =============================================
CREATE TABLE currency_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_currency_id UUID REFERENCES currencies(id) ON DELETE CASCADE,
    to_currency_id UUID REFERENCES currencies(id) ON DELETE CASCADE,
    exchange_rate DECIMAL(12,6) NOT NULL,
    effective_date DATE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(from_currency_id, to_currency_id, effective_date)
);

COMMENT ON TABLE currency_rates IS 'Historical exchange rates between currencies';

-- =============================================
-- 5. Chart of Accounts (COA) Table
-- Dynamic COA with multi-branch support
-- =============================================
CREATE TABLE chart_of_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_code VARCHAR(20) NOT NULL,
    account_name VARCHAR(200) NOT NULL,
    account_name_ar VARCHAR(200),
    account_type VARCHAR(50) NOT NULL CHECK (
        account_type IN (
            'asset', 'liability', 'equity', 'revenue', 'expense', 
            'contra_asset', 'contra_liability', 'contra_equity', 
            'contra_revenue', 'contra_expense'
        )
    ),
    parent_account_id UUID REFERENCES chart_of_accounts(id),
    level INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN DEFAULT true,
    is_system_account BOOLEAN DEFAULT false,
    balance_type VARCHAR(20) NOT NULL CHECK (balance_type IN ('debit', 'credit')),
    normal_balance VARCHAR(20) NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
    initial_balance DECIMAL(15,2) DEFAULT 0,
    current_balance DECIMAL(15,2) DEFAULT 0,
    branch_id UUID REFERENCES stores(id),  -- Multi-branch dimension
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(account_code, branch_id)
);

CREATE INDEX idx_coa_branch ON chart_of_accounts(branch_id);
CREATE INDEX idx_coa_type ON chart_of_accounts(account_type);
CREATE INDEX idx_coa_parent ON chart_of_accounts(parent_account_id);

COMMENT ON TABLE chart_of_accounts IS 'Dynamic Chart of Accounts with branch-level tracking';

-- =============================================
-- 6. Accounts Table (Running Balances)
-- Tracks account balances per period/branch
-- =============================================
CREATE TABLE accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chart_of_account_id UUID REFERENCES chart_of_accounts(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES stores(id),
    fiscal_year_id UUID REFERENCES fiscal_years(id),
    period_id UUID REFERENCES accounting_periods(id),
    opening_balance DECIMAL(15,2) DEFAULT 0,
    debit_total DECIMAL(15,2) DEFAULT 0,
    credit_total DECIMAL(15,2) DEFAULT 0,
    current_balance DECIMAL(15,2) DEFAULT 0,
    last_transaction_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(chart_of_account_id, branch_id, fiscal_year_id, period_id)
);

CREATE INDEX idx_accounts_coa ON accounts(chart_of_account_id);
CREATE INDEX idx_accounts_branch ON accounts(branch_id);
CREATE INDEX idx_accounts_period ON accounts(period_id);

COMMENT ON TABLE accounts IS 'Running balances for each account per period and branch';

-- =============================================
-- SECTION 2: PAYMENT & TRANSACTION TABLES
-- =============================================

-- =============================================
-- 7. Payment Methods Table
-- Dynamic admin-configurable payment methods
-- =============================================
CREATE TABLE payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    ledger_account_id UUID REFERENCES chart_of_accounts(id),  -- Links to GL
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_payment_methods_active ON payment_methods(is_active);

COMMENT ON TABLE payment_methods IS 'Dynamic payment methods with GL account linkage';

-- =============================================
-- 8. Journal Entries Table (GL Entries)
-- Double-entry accounting core
-- =============================================
CREATE TABLE journal_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_number VARCHAR(50) NOT NULL,
    entry_date DATE NOT NULL,
    description TEXT,
    reference_number VARCHAR(50),
    total_debit DECIMAL(15,2) NOT NULL DEFAULT 0,
    total_credit DECIMAL(15,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL CHECK (
        status IN ('draft', 'posted', 'reversed', 'cancelled')
    ) DEFAULT 'draft',
    fiscal_year_id UUID REFERENCES fiscal_years(id),
    period_id UUID REFERENCES accounting_periods(id),
    branch_id UUID REFERENCES stores(id),
    created_by UUID REFERENCES user_profiles(id),
    approved_by UUID REFERENCES user_profiles(id),
    posted_at TIMESTAMP WITH TIME ZONE,
    reversed_by UUID REFERENCES user_profiles(id),
    reversed_at TIMESTAMP WITH TIME ZONE,
    reversal_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(entry_number, branch_id)
);

CREATE INDEX idx_journal_entries_date ON journal_entries(entry_date);
CREATE INDEX idx_journal_entries_branch ON journal_entries(branch_id);
CREATE INDEX idx_journal_entries_status ON journal_entries(status);
CREATE INDEX idx_journal_entries_reference ON journal_entries(reference_number);

COMMENT ON TABLE journal_entries IS 'Core GL entries with double-entry bookkeeping';

-- =============================================
-- 9. Journal Entry Lines Table
-- Individual debit/credit line items
-- =============================================
CREATE TABLE journal_entry_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_entry_id UUID REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_id UUID REFERENCES chart_of_accounts(id),
    debit_amount DECIMAL(15,2) DEFAULT 0,
    credit_amount DECIMAL(15,2) DEFAULT 0,
    description TEXT,
    reference_id UUID,  -- Links to source document (sale_id, payment_id, etc.)
    reference_type VARCHAR(50),  -- 'sale', 'payment', 'purchase', 'expense'
    line_number INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT chk_debit_or_credit CHECK (
        (debit_amount > 0 AND credit_amount = 0) OR 
        (credit_amount > 0 AND debit_amount = 0) OR
        (debit_amount = 0 AND credit_amount = 0)
    )
);

CREATE INDEX idx_journal_lines_entry ON journal_entry_lines(journal_entry_id);
CREATE INDEX idx_journal_lines_account ON journal_entry_lines(account_id);
CREATE INDEX idx_journal_lines_reference ON journal_entry_lines(reference_id, reference_type);

COMMENT ON TABLE journal_entry_lines IS 'Individual debit/credit line items for GL entries';

-- Alias for compatibility
CREATE TABLE IF NOT EXISTS journal_entry_items (
    LIKE journal_entry_lines INCLUDING ALL
);

-- =============================================
-- 10. Cash Surplus Table
-- Tracks excess payments in cash sales
-- =============================================
CREATE TABLE cash_surplus (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID REFERENCES sales(id),
    customer_id UUID REFERENCES customers(id),
    original_amount DECIMAL(12,2) NOT NULL,  -- Amount paid by customer
    due_amount DECIMAL(12,2) NOT NULL,         -- Actual invoice amount
    surplus_amount DECIMAL(12,2) NOT NULL,      -- Change due to customer
    payment_method VARCHAR(20) NOT NULL,
    payment_method_id UUID REFERENCES payment_methods(id),
    reference_number VARCHAR(50),
    status VARCHAR(20) NOT NULL CHECK (
        status IN ('active', 'refunded', 'adjusted', 'applied_to_next')
    ) DEFAULT 'active',
    branch_id UUID REFERENCES stores(id),
    created_by UUID REFERENCES user_profiles(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    resolved_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_cash_surplus_sale ON cash_surplus(sale_id);
CREATE INDEX idx_cash_surplus_customer ON cash_surplus(customer_id);
CREATE INDEX idx_cash_surplus_status ON cash_surplus(status);

COMMENT ON TABLE cash_surplus IS 'Tracks excess payments (change to customer) in cash transactions';

-- =============================================
-- SECTION 3: DAILY TREASURY & RECONCILIATION
-- =============================================

-- =============================================
-- 11. Daily Collections Summary Table
-- Tracks daily collections per user/branch
-- =============================================
CREATE TABLE daily_collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_date DATE NOT NULL,
    branch_id UUID REFERENCES stores(id),
    user_id UUID REFERENCES user_profiles(id),  -- Cashier/collector
    payment_method_id UUID REFERENCES payment_methods(id),
    total_collected DECIMAL(15,2) DEFAULT 0,
    total_transactions INTEGER DEFAULT 0,
    total_sales DECIMAL(15,2) DEFAULT 0,
    total_installments DECIMAL(15,2) DEFAULT 0,
    total_expenses DECIMAL(15,2) DEFAULT 0,
    opening_balance DECIMAL(15,2) DEFAULT 0,
    closing_balance DECIMAL(15,2) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(branch_id, user_id, payment_method_id, collection_date)
);

CREATE INDEX idx_daily_collections_date ON daily_collections(collection_date);
CREATE INDEX idx_daily_collections_branch ON daily_collections(branch_id);
CREATE INDEX idx_daily_collections_user ON daily_collections(user_id);

COMMENT ON TABLE daily_collections IS 'Daily collection summary per user/branch/payment method';

-- =============================================
-- 12. Reconciliation Records Table
-- Detailed reconciliation tracking
-- =============================================
CREATE TABLE reconciliation_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID REFERENCES stores(id),
    reconciliation_date DATE NOT NULL,
    cashier_id UUID REFERENCES user_profiles(id),
    supervisor_id UUID REFERENCES user_profiles(id),
    
    -- System calculated amounts
    system_cash_sales DECIMAL(15,2) DEFAULT 0,
    system_card_sales DECIMAL(15,2) DEFAULT 0,
    system_transfer_sales DECIMAL(15,2) DEFAULT 0,
    system_wallet_sales DECIMAL(15,2) DEFAULT 0,
    system_installment_collections DECIMAL(15,2) DEFAULT 0,
    system_total_collected DECIMAL(15,2) DEFAULT 0,
    
    -- Actual remitted amounts
    actual_cash_remitted DECIMAL(15,2) DEFAULT 0,
    actual_card_remitted DECIMAL(15,2) DEFAULT 0,
    actual_transfer_remitted DECIMAL(15,2) DEFAULT 0,
    actual_wallet_remitted DECIMAL(15,2) DEFAULT 0,
    actual_total_remitted DECIMAL(15,2) DEFAULT 0,
    
    -- Differences
    cash_difference DECIMAL(15,2) DEFAULT 0,
    card_difference DECIMAL(15,2) DEFAULT 0,
    transfer_difference DECIMAL(15,2) DEFAULT 0,
    wallet_difference DECIMAL(15,2) DEFAULT 0,
    total_difference DECIMAL(15,2) DEFAULT 0,
    difference_percentage DECIMAL(5,2) DEFAULT 0,
    
    -- Approval workflow
    prepared_by UUID REFERENCES user_profiles(id),
    prepared_at TIMESTAMPTZ,
    verified_by UUID REFERENCES user_profiles(id),
    verified_at TIMESTAMPTZ,
    approved_by UUID REFERENCES user_profiles(id),
    approved_at TIMESTAMPTZ,
    rejection_reason TEXT,
    
    -- Status and notes
    status VARCHAR(20) NOT NULL CHECK (
        status IN ('pending', 'pending_review', 'reconciled', 'discrepancy', 'adjusted', 'approved')
    ) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(branch_id, reconciliation_date)
);

CREATE INDEX idx_reconciliation_date ON reconciliation_records(reconciliation_date);
CREATE INDEX idx_reconciliation_branch ON reconciliation_records(branch_id);
CREATE INDEX idx_reconciliation_status ON reconciliation_records(status);

COMMENT ON TABLE reconciliation_records IS 'Detailed daily reconciliation with per-payment-method tracking';

-- Legacy table for compatibility
CREATE TABLE IF NOT EXISTS daily_reconciliation (
    LIKE reconciliation_records INCLUDING ALL
);

-- =============================================
-- SECTION 4: AUDIT & COMPLIANCE
-- =============================================

-- =============================================
-- 13. Audit Log Table
-- Comprehensive audit trail
-- =============================================
CREATE TABLE audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name VARCHAR(100) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (
        action IN ('create', 'read', 'update', 'delete', 'post', 'reverse', 'approve', 'reject')
    ),
    field_changed VARCHAR(100),  -- For update: specific field
    old_value TEXT,
    new_value TEXT,
    old_values JSONB,  -- Full old record
    new_values JSONB,  -- Full new record
    user_id UUID REFERENCES user_profiles(id),
    user_name VARCHAR(200),
    ip_address INET,
    session_id VARCHAR(100),
    description TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_audit_log_table ON audit_log(table_name);
CREATE INDEX idx_audit_log_record ON audit_log(record_id);
CREATE INDEX idx_audit_log_user ON audit_log(user_id);
CREATE INDEX idx_audit_log_timestamp ON audit_log(timestamp);

COMMENT ON TABLE audit_log IS 'Comprehensive audit trail for all financial modifications';

-- Legacy table for compatibility
CREATE TABLE IF NOT EXISTS financial_audit_trail (
    LIKE audit_log INCLUDING ALL
);

-- =============================================
-- SECTION 5: TAX & COMPLIANCE
-- =============================================

-- =============================================
-- 14. Tax Rates Table
-- Configurable tax rates
-- =============================================
CREATE TABLE tax_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    rate DECIMAL(8,4) NOT NULL,
    is_active BOOLEAN DEFAULT true,
    is_default BOOLEAN DEFAULT false,
    is_inclusive BOOLEAN DEFAULT false,  -- Tax included in price
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

COMMENT ON TABLE tax_rates IS 'Configurable tax rates for sales and purchases';

-- =============================================
-- 15. Tax Transactions Table
-- Tracks tax per transaction
-- =============================================
CREATE TABLE tax_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_type VARCHAR(50) NOT NULL,  -- 'sale', 'purchase', 'expense'
    transaction_id UUID NOT NULL,
    tax_rate_id UUID REFERENCES tax_rates(id),
    taxable_amount DECIMAL(12,2) NOT NULL,
    tax_amount DECIMAL(12,2) NOT NULL,
    is_inclusive BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(transaction_type, transaction_id, tax_rate_id)
);

CREATE INDEX idx_tax_transactions_tx ON tax_transactions(transaction_type, transaction_id);

COMMENT ON TABLE tax_transactions IS 'Tracks tax applied to each transaction';

-- =============================================
-- SECTION 6: FUNCTIONS & PROCEDURES
-- =============================================

-- =============================================
-- Sequence for journal entry numbers
-- =============================================
CREATE SEQUENCE journal_entries_seq;

-- =============================================
-- Function: Generate journal entry number
-- Format: BR-YYYYMMDD-XXXX
-- =============================================
CREATE OR REPLACE FUNCTION generate_journal_entry_number(p_branch_id UUID)
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
    branch_prefix VARCHAR(10);
BEGIN
    -- Get branch prefix from store
    SELECT UPPER(LEFT(name_en, 3)) INTO branch_prefix 
    FROM stores WHERE id = p_branch_id LIMIT 1;
    
    IF branch_prefix IS NULL OR branch_prefix = '' THEN
        branch_prefix := 'GEN';
    END IF;
    
    -- Get next sequence number
    seq_num := nextval('journal_entries_seq');
    
    -- Format: BR-YYYYMMDD-XXXX
    new_number := branch_prefix || '-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Create journal entry with lines
-- Core GL entry creation
-- =============================================
CREATE OR REPLACE FUNCTION create_journal_entry(
    p_entry_date DATE,
    p_description TEXT,
    p_reference_number VARCHAR(50),
    p_branch_id UUID,
    p_created_by UUID,
    p_items JSONB
)
RETURNS UUID AS $$
DECLARE
    v_journal_entry_id UUID;
    v_total_debit DECIMAL(15,2) := 0;
    v_total_credit DECIMAL(15,2) := 0;
    v_fiscal_year_id UUID;
    v_period_id UUID;
    v_entry_number VARCHAR(50);
    v_item JSONB;
BEGIN
    -- Get active fiscal year
    SELECT id INTO v_fiscal_year_id 
    FROM fiscal_years 
    WHERE p_entry_date BETWEEN start_date AND end_date 
    AND is_active = true 
    LIMIT 1;
    
    IF v_fiscal_year_id IS NULL THEN
        -- Create fiscal year if not exists
        INSERT INTO fiscal_years (year, start_date, end_date, is_active)
        VALUES (EXTRACT(YEAR FROM p_entry_date), 
                DATE_TRUNC('year', p_entry_date),
                DATE_TRUNC('year', p_entry_date) + INTERVAL '1 year' - INTERVAL '1 day',
                true)
        RETURNING id INTO v_fiscal_year_id;
        
        -- Create default periods
        FOR i IN 1..12 LOOP
            INSERT INTO accounting_periods (fiscal_year_id, period_name, period_number, start_date, end_date)
            VALUES (v_fiscal_year_id, 
                    TO_CHAR(DATE_TRUNC('month', p_entry_date) + (i-1) * INTERVAL '1 month', 'Month'),
                    i,
                    DATE_TRUNC('month', p_entry_date) + (i-1) * INTERVAL '1 month',
                    DATE_TRUNC('month', p_entry_date) + i * INTERVAL '1 month' - INTERVAL '1 day'
            );
        END LOOP;
    END IF;
    
    -- Get period
    SELECT id INTO v_period_id 
    FROM accounting_periods 
    WHERE fiscal_year_id = v_fiscal_year_id 
    AND p_entry_date BETWEEN start_date AND end_date 
    LIMIT 1;
    
    -- Generate entry number
    v_entry_number := generate_journal_entry_number(p_branch_id);
    
    -- Create journal entry
    INSERT INTO journal_entries (
        entry_number, entry_date, description, reference_number,
        fiscal_year_id, period_id, branch_id, created_by, status,
        total_debit, total_credit
    ) VALUES (
        v_entry_number, p_entry_date, p_description, p_reference_number,
        v_fiscal_year_id, v_period_id, p_branch_id, p_created_by, 'posted',
        0, 0
    ) RETURNING id INTO v_journal_entry_id;
    
    -- Process line items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_total_debit := v_total_debit + COALESCE((v_item->>'debit_amount')::decimal, 0);
        v_total_credit := v_total_credit + COALESCE((v_item->>'credit_amount')::decimal, 0);
        
        INSERT INTO journal_entry_lines (
            journal_entry_id, account_id, debit_amount, credit_amount,
            description, reference_id, reference_type, line_number
        ) VALUES (
            v_journal_entry_id,
            (v_item->>'account_id')::uuid,
            COALESCE((v_item->>'debit_amount')::decimal, 0),
            COALESCE((v_item->>'credit_amount')::decimal, 0),
            v_item->>'description',
            (v_item->>'reference_id')::uuid,
            v_item->>'reference_type',
            (v_item->>'line_number')::integer
        );
    END LOOP;
    
    -- Validate debit = credit
    IF v_total_debit != v_total_credit THEN
        RAISE EXCEPTION 'Debit (%) must equal Credit (%)', v_total_debit, v_total_credit;
    END IF;
    
    -- Update totals
    UPDATE journal_entries 
    SET total_debit = v_total_debit, total_credit = v_total_credit
    WHERE id = v_journal_entry_id;
    
    -- Update account balances
    PERFORM update_account_balances(v_journal_entry_id);
    
    -- Log to audit
    PERFORM log_audit(
        'journal_entries', v_journal_entry_id, 'create',
        NULL, to_jsonb(ROW(v_entry_number, p_description, v_total_debit, v_total_credit)),
        p_created_by, 'Journal entry created'
    );
    
    RETURN v_journal_entry_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Update account balances after JE
-- =============================================
CREATE OR REPLACE FUNCTION update_account_balances(p_journal_entry_id UUID)
RETURNS VOID AS $$
DECLARE
    v_branch_id UUID;
    v_fiscal_year_id UUID;
    v_period_id UUID;
    v_item RECORD;
BEGIN
    -- Get entry details
    SELECT branch_id, fiscal_year_id, period_id 
    INTO v_branch_id, v_fiscal_year_id, v_period_id
    FROM journal_entries WHERE id = p_journal_entry_id;
    
    -- Process each line item
    FOR v_item IN 
        SELECT account_id, debit_amount, credit_amount
        FROM journal_entry_lines
        WHERE journal_entry_id = p_journal_entry_id
    LOOP
        -- Upsert account balance
        INSERT INTO accounts (
            chart_of_account_id, branch_id, fiscal_year_id, period_id,
            opening_balance, debit_total, credit_total, current_balance,
            last_transaction_date
        )
        SELECT 
            v_item.account_id, v_branch_id, v_fiscal_year_id, v_period_id,
            COALESCE(a.opening_balance, 0),
            COALESCE(a.debit_total, 0) + v_item.debit_amount,
            COALESCE(a.credit_total, 0) + v_item.credit_amount,
            COALESCE(a.opening_balance, 0) + 
            COALESCE(a.debit_total, 0) + v_item.debit_amount - 
            (COALESCE(a.credit_total, 0) + v_item.credit_amount),
            CURRENT_DATE
        FROM chart_of_accounts coa
        LEFT JOIN accounts a ON 
            a.chart_of_account_id = coa.id AND
            a.branch_id = v_branch_id AND
            a.fiscal_year_id = v_fiscal_year_id AND
            a.period_id = v_period_id
        WHERE coa.id = v_item.account_id
        ON CONFLICT (chart_of_account_id, branch_id, fiscal_year_id, period_id) DO UPDATE SET
            debit_total = accounts.debit_total + v_item.debit_amount,
            credit_total = accounts.credit_total + v_item.credit_amount,
            current_balance = accounts.opening_balance + 
                              (accounts.debit_total + v_item.debit_amount) - 
                              (accounts.credit_total + v_item.credit_amount),
            last_transaction_date = CURRENT_DATE,
            updated_at = NOW();
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Process cash sale with excess payment
-- Handles change to customer logic
-- =============================================
CREATE OR REPLACE FUNCTION process_cash_sale_with_excess(
    p_sale_id UUID,
    p_customer_id UUID,
    p_total_amount DECIMAL(12,2),
    p_amount_received DECIMAL(12,2),
    p_payment_method VARCHAR(20),
    p_payment_method_id UUID,
    p_reference_number VARCHAR(50),
    p_branch_id UUID,
    p_created_by UUID
)
RETURNS UUID AS $$
DECLARE
    v_journal_entry_id UUID;
    v_change_amount DECIMAL(12,2);
    v_cash_surplus_id UUID;
    v_receivables_account_id UUID;
    v_cash_account_id UUID;
    v_surplus_account_id UUID;
    v_sales_revenue_account_id UUID;
    v_items JSONB;
BEGIN
    v_change_amount := p_amount_received - p_total_amount;
    
    -- Get default account IDs (these should be configured per branch)
    -- Accounts Receivable (1101)
    SELECT id INTO v_receivables_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1101' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- Cash (1102)
    SELECT id INTO v_cash_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1102' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- Change to Customer / Cash Surplus (4450)
    SELECT id INTO v_surplus_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '4450' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- Sales Revenue (4101)
    SELECT id INTO v_sales_revenue_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '4101' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- 1. Create cash surplus record if excess payment exists
    IF v_change_amount > 0 THEN
        INSERT INTO cash_surplus (
            sale_id, customer_id, original_amount, due_amount,
            surplus_amount, payment_method, payment_method_id,
            reference_number, status, branch_id, created_by
        ) VALUES (
            p_sale_id, p_customer_id, p_amount_received, p_total_amount,
            v_change_amount, p_payment_method, p_payment_method_id,
            p_reference_number, 'active', p_branch_id, p_created_by
        ) RETURNING id INTO v_cash_surplus_id;
    END IF;
    
    -- 2. Create journal entry for the SALE (not the full payment)
    -- Debit: Cash (actual amount received - change)
    -- Credit: Sales Revenue
    
    v_items := jsonb_build_array(
        jsonb_build_object(
            'account_id', v_cash_account_id,
            'debit_amount', p_total_amount,  -- Only record the due amount as cash received
            'credit_amount', 0,
            'description', 'Cash Received from Customer',
            'reference_id', p_sale_id,
            'reference_type', 'sale',
            'line_number', 1
        ),
        jsonb_build_object(
            'account_id', v_sales_revenue_account_id,
            'debit_amount', 0,
            'credit_amount', p_total_amount,
            'description', 'Sales Revenue - Cash Sale',
            'reference_id', p_sale_id,
            'reference_type', 'sale',
            'line_number', 2
        )
    );
    
    v_journal_entry_id := create_journal_entry(
        CURRENT_DATE,
        'Cash Sale - Invoice ' || p_reference_number,
        p_reference_number,
        p_branch_id,
        p_created_by,
        v_items
    );
    
    -- 3. If there's excess, record it separately in cash surplus liability
    IF v_change_amount > 0 AND v_cash_surplus_id IS NOT NULL THEN
        -- This is the change held for customer - not recorded as revenue
        -- It will be tracked in cash_surplus table
        INSERT INTO journal_entry_lines (
            journal_entry_id, account_id, debit_amount, credit_amount,
            description, reference_id, reference_type, line_number
        ) VALUES (
            v_journal_entry_id,
            v_surplus_account_id,
            v_change_amount,  -- Debit the surplus account
            0,
            'Change to Customer - Held by cashier',
            v_cash_surplus_id,
            'cash_surplus',
            3
        );
    END IF;
    
    RETURN v_journal_entry_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Record installment payment
-- =============================================
CREATE OR REPLACE FUNCTION record_installment_payment(
    p_installment_id UUID,
    p_amount DECIMAL(12,2),
    p_payment_method VARCHAR(20),
    p_payment_method_id UUID,
    p_received_by_name VARCHAR(200),
    p_received_by_id UUID,
    p_reference VARCHAR(50),
    p_notes TEXT,
    p_branch_id UUID
)
RETURNS UUID AS $$
DECLARE
    v_installment RECORD;
    v_sale_id UUID;
    v_customer_id UUID;
    v_journal_entry_id UUID;
    v_receivables_account_id UUID;
    v_cash_account_id UUID;
    v_interest_account_id UUID;
    v_items JSONB;
BEGIN
    -- Get installment details
    SELECT i.*, s.id as sale_id, s.store_id, c.id as customer_id
    INTO v_installment
    FROM installments i
    JOIN sales s ON s.id = i.sale_id
    JOIN customers c ON c.id = i.customer_id
    WHERE i.id = p_installment_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Installment not found: %', p_installment_id;
    END IF;
    
    -- Get GL accounts
    SELECT id INTO v_receivables_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1101' AND (branch_id = v_installment.store_id OR branch_id IS NULL)
    LIMIT 1;
    
    SELECT id INTO v_cash_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1102' AND (branch_id = v_installment.store_id OR branch_id IS NULL)
    LIMIT 1;
    
    SELECT id INTO v_interest_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '4104' AND (branch_id = v_installment.store_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- Create journal entry
    v_items := jsonb_build_array(
        jsonb_build_object(
            'account_id', v_cash_account_id,
            'debit_amount', p_amount,
            'credit_amount', 0,
            'description', 'Cash Received - Installment Payment',
            'reference_id', p_installment_id,
            'reference_type', 'installment',
            'line_number', 1
        ),
        jsonb_build_object(
            'account_id', v_receivables_account_id,
            'debit_amount', 0,
            'credit_amount', p_amount,
            'description', 'Accounts Receivable - Installment Payment',
            'reference_id', p_installment_id,
            'reference_type', 'installment',
            'line_number', 2
        )
    );
    
    v_journal_entry_id := create_journal_entry(
        CURRENT_DATE,
        'Installment Payment - ' || p_reference,
        p_reference,
        COALESCE(p_branch_id, v_installment.store_id),
        p_received_by_id,
        v_items
    );
    
    -- Update installment status
    UPDATE installments 
    SET paid_amount = COALESCE(paid_amount, 0) + p_amount,
        remaining_amount = remaining_amount - p_amount,
        months_paid = COALESCE(months_paid, 0) + 1,
        status = CASE 
            WHEN remaining_amount - p_amount <= 0 THEN 'completed'
            WHEN paid_amount > 0 THEN 'partial'
            ELSE 'pending'
        END,
        last_payment_date = CURRENT_DATE,
        updated_at = NOW()
    WHERE id = p_installment_id;
    
    -- Record payment in installments_payments
    INSERT INTO installment_payments (
        installment_id, payment_date, amount, payment_method,
        reference_number, notes, created_by
    ) VALUES (
        p_installment_id, CURRENT_DATE, p_amount, p_payment_method,
        p_reference, p_notes, p_received_by_id
    );
    
    RETURN v_journal_entry_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Record daily reconciliation
-- =============================================
CREATE OR REPLACE FUNCTION record_daily_reconciliation(
    p_branch_id UUID,
    p_reconciliation_date DATE,
    p_cashier_id UUID,
    p_supervisor_id UUID,
    p_system_cash_sales DECIMAL(12,2),
    p_system_card_sales DECIMAL(12,2),
    p_system_transfer_sales DECIMAL(12,2),
    p_system_installment_collections DECIMAL(12,2),
    p_actual_cash_remitted DECIMAL(12,2),
    p_actual_card_remitted DECIMAL(12,2),
    p_actual_transfer_remitted DECIMAL(12,2),
    p_notes TEXT
)
RETURNS UUID AS $$
DECLARE
    v_system_total DECIMAL(15,2);
    v_actual_total DECIMAL(15,2);
    v_total_difference DECIMAL(15,2);
    v_difference_percentage DECIMAL(5,2);
    v_record_id UUID;
BEGIN
    -- Calculate totals
    v_system_total := p_system_cash_sales + p_system_card_sales + 
                      p_system_transfer_sales + p_system_installment_collections;
    v_actual_total := p_actual_cash_remitted + p_actual_card_remitted + p_actual_transfer_remitted;
    v_total_difference := v_actual_total - v_system_total;
    
    -- Calculate percentage
    v_difference_percentage := CASE 
        WHEN v_system_total > 0 
        THEN (v_total_difference / v_system_total) * 100 
        ELSE 0 
    END;
    
    -- Insert reconciliation record
    INSERT INTO reconciliation_records (
        branch_id, reconciliation_date, cashier_id, supervisor_id,
        system_cash_sales, system_card_sales, system_transfer_sales,
        system_installment_collections, system_total_collected,
        actual_cash_remitted, actual_card_remitted, actual_transfer_remitted,
        actual_total_remitted,
        cash_difference, card_difference, transfer_difference,
        total_difference, difference_percentage,
        status, notes
    ) VALUES (
        p_branch_id, p_reconciliation_date, p_cashier_id, p_supervisor_id,
        p_system_cash_sales, p_system_card_sales, p_system_transfer_sales,
        p_system_installment_collections, v_system_total,
        p_actual_cash_remitted, p_actual_card_remitted, p_actual_transfer_remitted,
        v_actual_total,
        p_actual_cash_remitted - p_system_cash_sales,
        p_actual_card_remitted - p_system_card_sales,
        p_actual_transfer_remitted - p_system_transfer_sales,
        v_total_difference, v_difference_percentage,
        CASE WHEN v_total_difference = 0 THEN 'reconciled' ELSE 'discrepancy' END,
        p_notes
    ) RETURNING id INTO v_record_id;
    
    -- Update daily collections status
    UPDATE daily_collections 
    SET updated_at = NOW()
    WHERE branch_id = p_branch_id AND collection_date = p_reconciliation_date;
    
    RETURN v_record_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Log audit entry
-- =============================================
CREATE OR REPLACE FUNCTION log_audit(
    p_table_name VARCHAR(100),
    p_record_id UUID,
    p_action VARCHAR(20),
    p_old_values JSONB,
    p_new_values JSONB,
    p_user_id UUID,
    p_description TEXT
)
RETURNS VOID AS $$
DECLARE
    v_user_name VARCHAR(200);
BEGIN
    -- Get user name
    SELECT full_name INTO v_user_name 
    FROM user_profiles WHERE id = p_user_id;
    
    INSERT INTO audit_log (
        table_name, record_id, action, old_values, new_values,
        user_id, user_name, ip_address, description
    ) VALUES (
        p_table_name, p_record_id, p_action, p_old_values, p_new_values,
        p_user_id, v_user_name, inet_client_addr(), p_description
    );
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Calculate daily collections
-- Run this periodically to aggregate daily data
-- =============================================
CREATE OR REPLACE FUNCTION calculate_daily_collections(
    p_branch_id UUID,
    p_collection_date DATE,
    p_user_id UUID DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
    v_record RECORD;
BEGIN
    -- For each payment method
    FOR v_record IN 
        SELECT 
            s.store_id as branch_id,
            s.created_by as user_id,
            s.payment_method,
            SUM(s.paid_amount) as total_collected,
            COUNT(*) as transaction_count
        FROM sales s
        WHERE s.store_id = p_branch_id
        AND DATE(s.created_at) = p_collection_date
        AND s.status != 'cancelled'
        GROUP BY s.store_id, s.created_by, s.payment_method
    LOOP
        INSERT INTO daily_collections (
            collection_date, branch_id, user_id, payment_method_id,
            total_collected, total_transactions, total_sales
        ) VALUES (
            p_collection_date, v_record.branch_id, v_record.user_id,
            (SELECT id FROM payment_methods WHERE code = v_record.payment_method),
            v_record.total_collected, v_record.transaction_count, v_record.total_collected
        )
        ON CONFLICT (branch_id, user_id, payment_method_id, collection_date) DO UPDATE SET
            total_collected = EXCLUDED.total_collected,
            total_transactions = EXCLUDED.total_transactions,
            total_sales = EXCLUDED.total_sales,
            updated_at = NOW();
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- SECTION 7: TRIGGERS FOR AUTO-AUDIT
-- =============================================

-- =============================================
-- Trigger: Auto-audit journal entries
-- =============================================
CREATE OR REPLACE FUNCTION trigger_journal_audit()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM log_audit(
            TG_TABLE_NAME, NEW.id, 'create',
            NULL, to_jsonb(NEW),
            NEW.created_by, 'Journal entry created'
        );
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM log_audit(
            TG_TABLE_NAME, NEW.id, 'update',
            to_jsonb(OLD), to_jsonb(NEW),
            NEW.updated_by, 'Journal entry updated'
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        PERFORM log_audit(
            TG_TABLE_NAME, OLD.id, 'delete',
            to_jsonb(OLD), NULL,
            NULL, 'Journal entry deleted'
        );
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Apply triggers
CREATE TRIGGER journal_audit_trigger
    AFTER INSERT OR UPDATE OR DELETE ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION trigger_journal_audit();

CREATE TRIGGER journal_lines_audit_trigger
    AFTER INSERT OR UPDATE OR DELETE ON journal_entry_lines
    FOR EACH ROW EXECUTE FUNCTION trigger_journal_audit();

-- =============================================
-- SECTION 8: SAMPLE DATA
-- =============================================

-- Insert sample fiscal year
INSERT INTO fiscal_years (year, start_date, end_date, is_active) VALUES
(2026, '2026-01-01', '2026-12-31', true)
ON CONFLICT (year) DO NOTHING;

-- Insert sample accounting periods
INSERT INTO accounting_periods (fiscal_year_id, period_name, period_number, start_date, end_date) 
SELECT f.id, t.period_name, t.period_number, t.start_date::DATE, t.end_date::DATE
FROM fiscal_years f
CROSS JOIN (
    VALUES 
        ('January', 1, '2026-01-01'::DATE, '2026-01-31'::DATE),
        ('February', 2, '2026-02-01'::DATE, '2026-02-28'::DATE),
        ('March', 3, '2026-03-01'::DATE, '2026-03-31'::DATE),
        ('April', 4, '2026-04-01'::DATE, '2026-04-30'::DATE),
        ('May', 5, '2026-05-01'::DATE, '2026-05-31'::DATE),
        ('June', 6, '2026-06-01'::DATE, '2026-06-30'::DATE),
        ('July', 7, '2026-07-01'::DATE, '2026-07-31'::DATE),
        ('August', 8, '2026-08-01'::DATE, '2026-08-31'::DATE),
        ('September', 9, '2026-09-01'::DATE, '2026-09-30'::DATE),
        ('October', 10, '2026-10-01'::DATE, '2026-10-31'::DATE),
        ('November', 11, '2026-11-01'::DATE, '2026-11-30'::DATE),
        ('December', 12, '2026-12-01'::DATE, '2026-12-31'::DATE)
) AS t(period_name, period_number, start_date, end_date)
WHERE f.year = 2026
ON CONFLICT DO NOTHING;

-- Insert sample currencies
INSERT INTO currencies (code, name, symbol, is_default, exchange_rate) VALUES
('NAD', 'Namibian Dollar', 'N$', true, 1.000000),
('USD', 'US Dollar', '$', false, 0.054000),
('ZAR', 'South African Rand', 'R', false, 1.000000)
ON CONFLICT (code) DO NOTHING;

-- Insert sample chart of accounts
INSERT INTO chart_of_accounts (account_code, account_name, account_name_ar, account_type, level, balance_type, normal_balance, initial_balance) VALUES
-- Assets (1xxx)
('1101', 'Accounts Receivable', 'المدينون', 'asset', 1, 'debit', 'debit', 0),
('1102', 'Cash', 'النقدية', 'asset', 1, 'debit', 'debit', 0),
('1103', 'Bank', 'البنوك', 'asset', 1, 'debit', 'debit', 0),
('1104', 'Petty Cash', 'صندوق صغير', 'asset', 1, 'debit', 'debit', 0),
('1201', 'Inventory', 'المخزون', 'asset', 1, 'debit', 'debit', 0),
('1202', 'Inventory - Raw Materials', 'مخزون المواد الخام', 'asset', 2, 'debit', 'debit', 0),
('1203', 'Inventory - Finished Goods', 'مخزون المنتجات النهائية', 'asset', 2, 'debit', 'debit', 0),

-- Liabilities (2xxx)
('2101', 'Accounts Payable', 'الدائنون', 'liability', 1, 'credit', 'credit', 0),
('2102', 'Loans Payable', 'قروض مستحقة', 'liability', 1, 'credit', 'credit', 0),
('2103', 'Accrued Expenses', 'المصروفات المستحقة', 'liability', 1, 'credit', 'credit', 0),

-- Equity (3xxx)
('3101', 'Capital', 'رأس المال', 'equity', 1, 'credit', 'credit', 0),
('3102', 'Retained Earnings', 'الأرباح المحتجزة', 'equity', 1, 'credit', 'credit', 0),
('3103', 'Current Year Earnings', 'أرباح السنة الجارية', 'equity', 1, 'credit', 'credit', 0),

-- Revenue (4xxx)
('4101', 'Sales Revenue', 'مبيعات', 'revenue', 1, 'credit', 'credit', 0),
('4102', 'Sales Revenue - Cash', 'مبيعات نقدية', 'revenue', 2, 'credit', 'credit', 0),
('4103', 'Sales Revenue - Installment', 'مبيعات بالتقسيط', 'revenue', 2, 'credit', 'credit', 0),
('4104', 'Interest Income', 'دخل الفوائد', 'revenue', 1, 'credit', 'credit', 0),

-- Contra Revenue (4x5x)
('4450', 'Change to Customer', 'الفرق للعميل', 'contra_revenue', 1, 'debit', 'debit', 0),

-- Expenses (5xxx)
('5101', 'Cost of Goods Sold', 'تكلفة البضاعة المباعة', 'expense', 1, 'debit', 'debit', 0),
('5102', 'Purchases', 'المشتريات', 'expense', 1, 'debit', 'debit', 0),
('5201', 'Rent Expense', 'إيجار', 'expense', 1, 'debit', 'debit', 0),
('5202', 'Utilities', 'مرافق', 'expense', 1, 'debit', 'debit', 0),
('5203', 'Salaries and Wages', 'الرواتب والأجور', 'expense', 1, 'debit', 'debit', 0),
('5204', 'Marketing and Advertising', 'التسويق والإعلان', 'expense', 1, 'debit', 'debit', 0),
('5205', 'Office Supplies', 'مكتبة', 'expense', 1, 'debit', 'debit', 0),
('5206', 'Bank Fees', 'رسوم البنوك', 'expense', 1, 'debit', 'debit', 0),
('5207', 'Insurance', 'تأمين', 'expense', 1, 'debit', 'debit', 0),
('5208', 'Maintenance', 'صيانة', 'expense', 1, 'debit', 'debit', 0),
('5209', 'Travel and Entertainment', 'سفر وتسلية', 'expense', 1, 'debit', 'debit', 0),
('5210', 'Miscellaneous Expenses', 'مصروفات متنوعة', 'expense', 1, 'debit', 'debit', 0),

-- Contra Expense
('5450', 'Purchase Discounts', 'خصومات المشتريات', 'contra_expense', 1, 'credit', 'credit', 0)
ON CONFLICT (account_code, branch_id) DO NOTHING;

-- Insert sample payment methods
INSERT INTO payment_methods (name, name_ar, code, description, ledger_account_id) 
SELECT 
    pm.name, pm.name_ar, pm.code, pm.description,
    (SELECT id FROM chart_of_accounts WHERE account_code = 
        CASE pm.code 
            WHEN 'CASH' THEN '1102'
            WHEN 'VISA' THEN '1103'
            WHEN 'TRANSFER' THEN '1103'
            WHEN 'WALLET' THEN '1103'
            WHEN 'INSTALLMENT' THEN '1101'
        END LIMIT 1)
FROM (VALUES
    ('Cash', 'نقدية', 'CASH', 'Cash payments'),
    ('Visa Card', 'بطاقة فيزا', 'VISA', 'Visa card payments'),
    ('Bank Transfer', 'تحويل بنكي', 'TRANSFER', 'Bank transfer payments'),
    ('Mobile Wallet', 'محفظة محمولة', 'WALLET', 'Mobile wallet payments'),
    ('Installment', 'تقسيط', 'INSTALLMENT', 'Installment payments')
) AS pm(name, name_ar, code, description)
ON CONFLICT (code) DO NOTHING;

-- Insert sample tax rates
INSERT INTO tax_rates (name, name_ar, rate, is_default, is_active) VALUES
('VAT', 'ضريبة القيمة المضافة', 0.1500, true, true),
('Sales Tax', 'ضريبة المبيعات', 0.1000, false, false)
ON CONFLICT DO NOTHING;

-- =============================================
-- SECTION 9: VIEWS FOR REPORTING
-- =============================================

-- =============================================
-- View: Trial Balance
-- =============================================
CREATE OR REPLACE VIEW trial_balance AS
SELECT 
    coa.account_code,
    coa.account_name,
    coa.account_type,
    coa.level,
    COALESCE(a.debit_total, 0) as debit_total,
    COALESCE(a.credit_total, 0) as credit_total,
    COALESCE(a.current_balance, 0) as current_balance,
    CASE 
        WHEN coa.normal_balance = 'debit' THEN 'Debit'
        ELSE 'Credit'
    END as normal_balance
FROM chart_of_accounts coa
LEFT JOIN accounts a ON a.chart_of_account_id = coa.id
LEFT JOIN stores s ON s.id = a.branch_id AND s.is_default = true
LEFT JOIN fiscal_years fy ON fy.id = a.fiscal_year_id AND fy.is_active = true
WHERE coa.is_active = true
ORDER BY coa.account_code;

-- =============================================
-- View: Cash Surplus Report
-- =============================================
CREATE OR REPLACE VIEW cash_surplus_report AS
SELECT 
    cs.id,
    cs.sale_id,
    s.invoice_number,
    cs.customer_id,
    c.name as customer_name,
    cs.original_amount,
    cs.due_amount,
    cs.surplus_amount,
    cs.payment_method,
    cs.status,
    cs.created_at,
    cs.resolved_at,
    st.name_en as branch_name
FROM cash_surplus cs
JOIN sales s ON s.id = cs.sale_id
JOIN customers c ON c.id = cs.customer_id
LEFT JOIN stores st ON st.id = cs.branch_id
WHERE cs.status = 'active'
ORDER BY cs.created_at DESC;

-- =============================================
-- View: Daily Reconciliation Report
-- =============================================
CREATE OR REPLACE VIEW daily_reconciliation_report AS
SELECT 
    rr.id,
    rr.reconciliation_date,
    st.name_en as branch_name,
    up1.full_name as cashier_name,
    up2.full_name as supervisor_name,
    rr.system_cash_sales,
    rr.system_card_sales,
    rr.system_total_collected,
    rr.actual_cash_remitted,
    rr.actual_card_remitted,
    rr.actual_total_remitted,
    rr.total_difference,
    rr.difference_percentage,
    rr.status,
    rr.notes
FROM reconciliation_records rr
LEFT JOIN stores st ON st.id = rr.branch_id
LEFT JOIN user_profiles up1 ON up1.id = rr.cashier_id
LEFT JOIN user_profiles up2 ON up2.id = rr.supervisor_id
ORDER BY rr.reconciliation_date DESC;

-- =============================================
-- View: Daily Collections Summary
-- =============================================
CREATE OR REPLACE VIEW daily_collections_summary AS
SELECT 
    dc.collection_date,
    st.name_en as branch_name,
    up.full_name as user_name,
    pm.name as payment_method,
    dc.total_collected,
    dc.total_transactions,
    dc.total_sales,
    dc.total_installments,
    dc.closing_balance
FROM daily_collections dc
LEFT JOIN stores st ON st.id = dc.branch_id
LEFT JOIN user_profiles up ON up.id = dc.user_id
LEFT JOIN payment_methods pm ON pm.id = dc.payment_method_id
ORDER BY dc.collection_date DESC, st.name_en;

-- =============================================
-- View: Financial Audit Report
-- =============================================
CREATE OR REPLACE VIEW financial_audit_report AS
SELECT 
    al.id,
    al.table_name,
    al.record_id,
    al.action,
    al.user_name,
    al.timestamp,
    al.description,
    al.ip_address,
    al.old_values,
    al.new_values
FROM audit_log al
ORDER BY al.timestamp DESC;

-- =============================================
-- View: Installment Status Summary
-- =============================================
CREATE OR REPLACE VIEW installment_status_summary AS
SELECT 
    i.id,
    i.sale_id,
    s.invoice_number,
    c.name as customer_name,
    i.total_amount,
    i.paid_amount,
    i.remaining_amount,
    i.installment_amount,
    i.number_of_months,
    i.months_paid,
    i.status,
    i.start_date,
    i.end_date,
    i.next_due_date,
    CASE 
        WHEN i.status = 'completed' THEN 100 
        WHEN i.number_of_months > 0 THEN ROUND((i.months_paid * 100.0 / i.number_of_months), 2)
        ELSE 0 
    END as payment_progress_percentage,
    st.name_en as branch_name
FROM installments i
JOIN sales s ON s.id = i.sale_id
JOIN customers c ON c.id = i.customer_id
LEFT JOIN stores st ON st.id = s.store_id
ORDER BY i.next_due_date ASC NULLS LAST;

-- =============================================
-- SECTION 10: ROW LEVEL SECURITY (RLS)
-- =============================================

-- Enable RLS on all financial tables
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entry_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_surplus ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE reconciliation_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE currency_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_transactions ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
-- Journals: Full access for authenticated users (can be refined)
CREATE POLICY "journal_entries_select" ON journal_entries FOR SELECT TO authenticated USING (true);
CREATE POLICY "journal_entries_insert" ON journal_entries FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "journal_entries_update" ON journal_entries FOR UPDATE TO authenticated USING (true);

CREATE POLICY "journal_lines_select" ON journal_entry_lines FOR SELECT TO authenticated USING (true);
CREATE POLICY "journal_lines_insert" ON journal_entry_lines FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "accounts_select" ON accounts FOR SELECT TO authenticated USING (true);
CREATE POLICY "coa_select" ON chart_of_accounts FOR SELECT TO authenticated USING (true);
CREATE POLICY "coa_insert" ON chart_of_accounts FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "coa_update" ON chart_of_accounts FOR UPDATE TO authenticated USING (true);

CREATE POLICY "cash_surplus_select" ON cash_surplus FOR SELECT TO authenticated USING (true);
CREATE POLICY "cash_surplus_insert" ON cash_surplus FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "cash_surplus_update" ON cash_surplus FOR UPDATE TO authenticated USING (true);

CREATE POLICY "daily_collections_select" ON daily_collections FOR SELECT TO authenticated USING (true);
CREATE POLICY "daily_collections_insert" ON daily_collections FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "daily_collections_update" ON daily_collections FOR UPDATE TO authenticated USING (true);

CREATE POLICY "reconciliation_select" ON reconciliation_records FOR SELECT TO authenticated USING (true);
CREATE POLICY "reconciliation_insert" ON reconciliation_records FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "reconciliation_update" ON reconciliation_records FOR UPDATE TO authenticated USING (true);

CREATE POLICY "audit_log_select" ON audit_log FOR SELECT TO authenticated USING (true);

CREATE POLICY "payment_methods_select" ON payment_methods FOR SELECT TO authenticated USING (true);
CREATE POLICY "payment_methods_insert" ON payment_methods FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "payment_methods_update" ON payment_methods FOR UPDATE TO authenticated USING (true);

CREATE POLICY "fiscal_years_select" ON fiscal_years FOR SELECT TO authenticated USING (true);
CREATE POLICY "accounting_periods_select" ON accounting_periods FOR SELECT TO authenticated USING (true);
CREATE POLICY "currencies_select" ON currencies FOR SELECT TO authenticated USING (true);
CREATE POLICY "tax_rates_select" ON tax_rates FOR SELECT TO authenticated USING (true);
CREATE POLICY "tax_rates_insert" ON tax_rates FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "tax_rates_update" ON tax_rates FOR UPDATE TO authenticated USING (true);
CREATE POLICY "tax_transactions_select" ON tax_transactions FOR SELECT TO authenticated USING (true);
CREATE POLICY "tax_transactions_insert" ON tax_transactions FOR INSERT TO authenticated WITH CHECK (true);

-- =============================================
-- SECTION 11: GRANT PERMISSIONS
-- =============================================

-- Grant schema usage
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO anon;

-- Grant table permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;

-- Grant sequence permissions
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO anon;

-- Grant function permissions
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon;

-- Set default privileges
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;

-- =============================================
-- FINAL MESSAGE
-- =============================================
SELECT 'Enhanced Accounting System Schema created successfully!' as status;
