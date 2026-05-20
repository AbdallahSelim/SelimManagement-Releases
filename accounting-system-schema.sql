-- =============================================
-- Enhanced Accounting System Schema (Complete)
-- =============================================

-- Drop existing tables if they exist
DROP TABLE IF EXISTS journal_entries CASCADE;
DROP TABLE IF EXISTS journal_entry_items CASCADE;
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

-- =============================================
-- 1. Fiscal Years Table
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

-- =============================================
-- 2. Accounting Periods Table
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

-- =============================================
-- 3. Currencies Table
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

-- =============================================
-- 4. Currency Rates Table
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

-- =============================================
-- 5. Chart of Accounts Table
-- =============================================
CREATE TABLE chart_of_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_code VARCHAR(20) NOT NULL,
    account_name VARCHAR(200) NOT NULL,
    account_name_ar VARCHAR(200),
    account_type VARCHAR(50) NOT NULL CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense', 'contra_asset', 'contra_liability', 'contra_equity', 'contra_revenue', 'contra_expense')),
    parent_account_id UUID REFERENCES chart_of_accounts(id),
    level INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN DEFAULT true,
    is_system_account BOOLEAN DEFAULT false,
    balance_type VARCHAR(20) NOT NULL CHECK (balance_type IN ('debit', 'credit')),
    normal_balance VARCHAR(20) NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
    initial_balance DECIMAL(15,2) DEFAULT 0,
    current_balance DECIMAL(15,2) DEFAULT 0,
    branch_id UUID REFERENCES stores(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(account_code, branch_id)
);

-- =============================================
-- 6. Accounts Table (Running Balances)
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

-- =============================================
-- 7. Payment Methods Table
-- =============================================
CREATE TABLE payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    ledger_account_id UUID REFERENCES chart_of_accounts(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 8. Journal Entries Table
-- =============================================
CREATE TABLE journal_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_number VARCHAR(50) NOT NULL,
    entry_date DATE NOT NULL,
    description TEXT,
    reference_number VARCHAR(50),
    total_debit DECIMAL(15,2) NOT NULL DEFAULT 0,
    total_credit DECIMAL(15,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL CHECK (status IN ('draft', 'posted', 'reversed', 'cancelled')) DEFAULT 'draft',
    fiscal_year_id UUID REFERENCES fiscal_years(id),
    period_id UUID REFERENCES accounting_periods(id),
    branch_id UUID REFERENCES stores(id),
    created_by UUID,
    approved_by UUID,
    posted_at TIMESTAMP WITH TIME ZONE,
    reversed_by UUID,
    reversed_at TIMESTAMP WITH TIME ZONE,
    reversal_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(entry_number, branch_id)
);

-- =============================================
-- 9. Journal Entry Items Table
-- =============================================
CREATE TABLE journal_entry_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_entry_id UUID REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_id UUID REFERENCES chart_of_accounts(id),
    debit_amount DECIMAL(15,2) DEFAULT 0,
    credit_amount DECIMAL(15,2) DEFAULT 0,
    description TEXT,
    reference_id UUID,
    reference_type VARCHAR(50),
    line_number INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CHECK (debit_amount > 0 OR credit_amount > 0),
    CHECK (debit_amount = 0 OR credit_amount = 0)
);

-- =============================================
-- 10. Cash Surplus Table (For Excess Payments)
-- =============================================
CREATE TABLE cash_surplus (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID REFERENCES sales(id),
    customer_id UUID REFERENCES customers(id),
    original_amount DECIMAL(12,2) NOT NULL,
    due_amount DECIMAL(12,2) NOT NULL,
    surplus_amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(20) NOT NULL,
    reference_number VARCHAR(50),
    status VARCHAR(20) NOT NULL CHECK (status IN ('active', 'refunded', 'adjusted')) DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    resolved_at TIMESTAMP WITH TIME ZONE
);

-- =============================================
-- 11. Daily Reconciliation Table
-- =============================================
CREATE TABLE daily_reconciliation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID REFERENCES stores(id),
    reconciliation_date DATE NOT NULL,
    cashier_id UUID,
    supervisor_id UUID,
    opening_balance DECIMAL(12,2) DEFAULT 0,
    system_calculated_amount DECIMAL(12,2) NOT NULL,
    actual_remitted_amount DECIMAL(12,2) NOT NULL,
    difference_amount DECIMAL(12,2) NOT NULL,
    difference_percentage DECIMAL(5,2) DEFAULT 0,
    status VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'reconciled', 'discrepancy', 'adjusted')) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(branch_id, reconciliation_date)
);

-- =============================================
-- 12. Financial Audit Trail Table
-- =============================================
CREATE TABLE financial_audit_trail (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name VARCHAR(100) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('create', 'update', 'delete', 'post', 'reverse')),
    old_values JSONB,
    new_values JSONB,
    user_id UUID,
    user_name VARCHAR(200),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ip_address INET,
    description TEXT
);

-- =============================================
-- 13. Tax Rates Table
-- =============================================
CREATE TABLE tax_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    rate DECIMAL(8,4) NOT NULL,
    is_active BOOLEAN DEFAULT true,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 14. Tax Transactions Table
-- =============================================
CREATE TABLE tax_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_type VARCHAR(50) NOT NULL,
    transaction_id UUID NOT NULL,
    tax_rate_id UUID REFERENCES tax_rates(id),
    taxable_amount DECIMAL(12,2) NOT NULL,
    tax_amount DECIMAL(12,2) NOT NULL,
    is_inclusive BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(transaction_type, transaction_id, tax_rate_id)
);

-- =============================================
-- Functions and Triggers
-- =============================================

-- Function to generate journal entry number
CREATE FUNCTION generate_journal_entry_number(p_branch_id UUID)
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
    branch_prefix VARCHAR(10);
BEGIN
    -- Get branch prefix
    SELECT LEFT(name_en, 3) INTO branch_prefix 
    FROM stores WHERE id = p_branch_id LIMIT 1;
    
    IF branch_prefix IS NULL THEN
        branch_prefix := 'GEN';
    END IF;
    
    -- Get next sequence number
    seq_num := nextval('journal_entries_seq');
    
    -- Format: BR-YYYYMMDD-XXXX
    new_number := branch_prefix || '-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Function to create journal entry
CREATE FUNCTION create_journal_entry(
    p_entry_date DATE,
    p_description TEXT,
    p_reference_number VARCHAR(50),
    p_branch_id UUID,
    p_created_by UUID,
    p_items JSONB[]
)
RETURNS UUID AS $$
DECLARE
    v_journal_entry_id UUID;
    v_total_debit DECIMAL(15,2) := 0;
    v_total_credit DECIMAL(15,2) := 0;
    v_fiscal_year_id UUID;
    v_period_id UUID;
    v_entry_number VARCHAR(50);
    i INTEGER;
BEGIN
    -- Get fiscal year and period
    SELECT id INTO v_fiscal_year_id 
    FROM fiscal_years 
    WHERE p_entry_date BETWEEN start_date AND end_date 
    AND is_active = true 
    LIMIT 1;
    
    IF v_fiscal_year_id IS NULL THEN
        RAISE EXCEPTION 'No active fiscal year for date %', p_entry_date;
    END IF;
    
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
        fiscal_year_id, period_id, branch_id, created_by, status
    ) VALUES (
        v_entry_number, p_entry_date, p_description, p_reference_number,
        v_fiscal_year_id, v_period_id, p_branch_id, p_created_by, 'posted'
    ) RETURNING id INTO v_journal_entry_id;
    
    -- Process items
    FOR i IN 0..array_length(p_items, 1) - 1 LOOP
        IF p_items[i]->>'debit_amount'::text != '' THEN
            v_total_debit := v_total_debit + (p_items[i]->>'debit_amount')::decimal;
        END IF;
        IF p_items[i]->>'credit_amount'::text != '' THEN
            v_total_credit := v_total_credit + (p_items[i]->>'credit_amount')::decimal;
        END IF;
        
        INSERT INTO journal_entry_items (
            journal_entry_id, account_id, debit_amount, credit_amount,
            description, reference_id, reference_type, line_number
        ) VALUES (
            v_journal_entry_id,
            (p_items[i]->>'account_id')::uuid,
            (p_items[i]->>'debit_amount')::decimal,
            (p_items[i]->>'credit_amount')::decimal,
            p_items[i]->>'description',
            (p_items[i]->>'reference_id')::uuid,
            p_items[i]->>'reference_type',
            i + 1
        );
    END LOOP;
    
    -- Update totals
    UPDATE journal_entries 
    SET total_debit = v_total_debit, total_credit = v_total_credit
    WHERE id = v_journal_entry_id;
    
    -- Update account balances
    PERFORM update_account_balances(v_journal_entry_id);
    
    RETURN v_journal_entry_id;
END;
$$ LANGUAGE plpgsql;

-- Function to update account balances
CREATE FUNCTION update_account_balances(p_journal_entry_id UUID)
RETURNS VOID AS $$
DECLARE
    v_branch_id UUID;
    v_fiscal_year_id UUID;
    v_period_id UUID;
    v_item RECORD;
BEGIN
    -- Get branch, fiscal year, and period from journal entry
    SELECT branch_id, fiscal_year_id, period_id 
    INTO v_branch_id, v_fiscal_year_id, v_period_id
    FROM journal_entries WHERE id = p_journal_entry_id;
    
    -- Process each item in the journal entry
    FOR v_item IN 
        SELECT account_id, debit_amount, credit_amount
        FROM journal_entry_items
        WHERE journal_entry_id = p_journal_entry_id
    LOOP
        -- Update or create account record
        INSERT INTO accounts (
            chart_of_account_id, branch_id, fiscal_year_id, period_id,
            opening_balance, debit_total, credit_total, current_balance
        )
        SELECT 
            coa.id, v_branch_id, v_fiscal_year_id, v_period_id,
            COALESCE(a.opening_balance, 0),
            COALESCE(a.debit_total, 0) + v_item.debit_amount,
            COALESCE(a.credit_total, 0) + v_item.credit_amount,
            COALESCE(a.opening_balance, 0) + 
            COALESCE(a.debit_total, 0) + v_item.debit_amount - 
            (COALESCE(a.credit_total, 0) + v_item.credit_amount)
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

-- Function to handle cash sale with excess payment
CREATE FUNCTION process_cash_sale_with_excess(
    p_sale_id UUID,
    p_customer_id UUID,
    p_total_amount DECIMAL(12,2),
    p_amount_received DECIMAL(12,2),
    p_payment_method VARCHAR(20),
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
BEGIN
    v_change_amount := p_amount_received - p_total_amount;
    
    -- Get account IDs
    SELECT id INTO v_receivables_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1101' AND branch_id = p_branch_id;
    
    SELECT id INTO v_cash_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1102' AND branch_id = p_branch_id;
    
    SELECT id INTO v_surplus_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '4450' AND branch_id = p_branch_id;
    
    -- Create cash surplus record if there's excess payment
    IF v_change_amount > 0 THEN
        INSERT INTO cash_surplus (
            sale_id, customer_id, original_amount, due_amount,
            surplus_amount, payment_method, reference_number, status
        ) VALUES (
            p_sale_id, p_customer_id, p_amount_received, p_total_amount,
            v_change_amount, p_payment_method, p_reference_number, 'active'
        ) RETURNING id INTO v_cash_surplus_id;
    END IF;
    
    -- Create journal entry for the sale
    v_journal_entry_id := create_journal_entry(
        CURRENT_DATE,
        'Cash Sale - Invoice ' || (SELECT invoice_number FROM sales WHERE id = p_sale_id),
        (SELECT invoice_number FROM sales WHERE id = p_sale_id),
        p_branch_id,
        p_created_by,
        ARRAY[
            jsonb_build_object(
                'account_id', v_receivables_account_id,
                'debit_amount', p_total_amount,
                'credit_amount', 0,
                'description', 'Accounts Receivable - Sale',
                'reference_id', p_sale_id,
                'reference_type', 'sale'
            ),
            jsonb_build_object(
                'account_id', v_cash_account_id,
                'debit_amount', 0,
                'credit_amount', p_total_amount,
                'description', 'Cash Received',
                'reference_id', p_sale_id,
                'reference_type', 'sale'
            )
        ]
    );
    
    -- Create journal entry for excess payment if applicable
    IF v_change_amount > 0 THEN
        create_journal_entry(
            CURRENT_DATE,
            'Cash Surplus - Change to Customer',
            'Change for Sale ' || (SELECT invoice_number FROM sales WHERE id = p_sale_id),
            p_branch_id,
            p_created_by,
            ARRAY[
                jsonb_build_object(
                    'account_id', v_cash_account_id,
                    'debit_amount', v_change_amount,
                    'credit_amount', 0,
                    'description', 'Cash Surplus - Change to Customer',
                    'reference_id', v_cash_surplus_id,
                    'reference_type', 'cash_surplus'
                ),
                jsonb_build_object(
                    'account_id', v_surplus_account_id,
                    'debit_amount', 0,
                    'credit_amount', v_change_amount,
                    'description', 'Change to Customer',
                    'reference_id', v_cash_surplus_id,
                    'reference_type', 'cash_surplus'
                )
            ]
        );
    END IF;
    
    RETURN v_journal_entry_id;
END;
$$ LANGUAGE plpgsql;

-- Function to record installment payment
CREATE FUNCTION record_installment_payment(
    p_installment_id UUID,
    p_amount DECIMAL(12,2),
    p_payment_method VARCHAR(20),
    p_received_by_name VARCHAR(200),
    p_reference VARCHAR(50),
    p_notes TEXT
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
BEGIN
    -- Get installment details
    SELECT i.*, s.id as sale_id, c.id as customer_id
    INTO v_installment
    FROM installments i
    JOIN sales s ON s.id = i.sale_id
    JOIN customers c ON c.id = i.customer_id
    WHERE i.id = p_installment_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Installment not found';
    END IF;
    
    -- Get account IDs
    SELECT id INTO v_receivables_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1101' AND branch_id = v_installment.store_id;
    
    SELECT id INTO v_cash_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1102' AND branch_id = v_installment.store_id;
    
    SELECT id INTO v_interest_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '6510' AND branch_id = v_installment.store_id;
    
    -- Create journal entry
    v_journal_entry_id := create_journal_entry(
        CURRENT_DATE,
        'Installment Payment - ' || v_installment.installment_amount,
        p_reference,
        v_installment.store_id,
        (SELECT id FROM user_profiles WHERE name = p_received_by_name),
        ARRAY[
            jsonb_build_object(
                'account_id', v_receivables_account_id,
                'debit_amount', p_amount,
                'credit_amount', 0,
                'description', 'Accounts Receivable - Installment Payment',
                'reference_id', p_installment_id,
                'reference_type', 'installment'
            ),
            jsonb_build_object(
                'account_id', v_cash_account_id,
                'debit_amount', 0,
                'credit_amount', p_amount,
                'description', 'Cash Received - Installment Payment',
                'reference_id', p_installment_id,
                'reference_type', 'installment'
            )
        ]
    );
    
    -- Update installment
    UPDATE installments 
    SET paid_amount = paid_amount + p_amount,
        remaining_amount = remaining_amount - p_amount,
        months_paid = months_paid + 1,
        status = CASE 
            WHEN remaining_amount - p_amount <= 0 THEN 'completed'
            WHEN paid_amount > 0 THEN 'partial'
            ELSE 'pending'
        END,
        last_payment_date = CURRENT_DATE
    WHERE id = p_installment_id;
    
    -- Record payment
    INSERT INTO installment_payments (
        installment_id, payment_date, amount, payment_method,
        received_by_name, reference_number, notes
    ) VALUES (
        p_installment_id, CURRENT_DATE, p_amount, p_payment_method,
        p_received_by_name, p_reference, p_notes
    );
    
    RETURN v_journal_entry_id;
END;
$$ LANGUAGE plpgsql;

-- Function to record daily reconciliation
CREATE FUNCTION record_daily_reconciliation(
    p_branch_id UUID,
    p_reconciliation_date DATE,
    p_cashier_id UUID,
    p_supervisor_id UUID,
    p_opening_balance DECIMAL(12,2),
    p_system_calculated_amount DECIMAL(12,2),
    p_actual_remitted_amount DECIMAL(12,2),
    p_notes TEXT
)
RETURNS UUID AS $$
DECLARE
    v_difference_amount DECIMAL(12,2);
    v_difference_percentage DECIMAL(5,2);
    v_reconciliation_id UUID;
BEGIN
    v_difference_amount := p_system_calculated_amount - p_actual_remitted_amount;
    v_difference_percentage := CASE 
        WHEN p_system_calculated_amount > 0 
        THEN (v_difference_amount / p_system_calculated_amount) * 100 
        ELSE 0 
    END;
    
    INSERT INTO daily_reconciliation (
        branch_id, reconciliation_date, cashier_id, supervisor_id,
        opening_balance, system_calculated_amount, actual_remitted_amount,
        difference_amount, difference_percentage, notes, status
    ) VALUES (
        p_branch_id, p_reconciliation_date, p_cashier_id, p_supervisor_id,
        p_opening_balance, p_system_calculated_amount, p_actual_remitted_amount,
        v_difference_amount, v_difference_percentage, p_notes, 'reconciled'
    ) RETURNING id INTO v_reconciliation_id;
    
    RETURN v_reconciliation_id;
END;
$$ LANGUAGE plpgsql;

-- Function to log financial audit trail
CREATE FUNCTION log_financial_audit(
    p_table_name VARCHAR(100),
    p_record_id UUID,
    p_action VARCHAR(20),
    p_old_values JSONB,
    p_new_values JSONB,
    p_user_id UUID,
    p_user_name VARCHAR(200),
    p_description TEXT
)
RETURNS VOID AS $$
BEGIN
    INSERT INTO financial_audit_trail (
        table_name, record_id, action, old_values, new_values,
        user_id, user_name, ip_address, description
    ) VALUES (
        p_table_name, p_record_id, p_action, p_old_values, p_new_values,
        p_user_id, p_user_name, inet_client_addr(), p_description
    );
END;
$$ LANGUAGE plpgsql;

-- Create sequences
CREATE SEQUENCE journal_entries_seq;

-- Create triggers for audit trail
CREATE OR REPLACE FUNCTION trigger_financial_audit()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM log_financial_audit(
            TG_TABLE_NAME,
            NEW.id,
            'create',
            NULL,
            to_jsonb(NEW),
            NEW.created_by,
            (SELECT name FROM user_profiles WHERE id = NEW.created_by),
            'Record created'
        );
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM log_financial_audit(
            TG_TABLE_NAME,
            NEW.id,
            'update',
            to_jsonb(OLD),
            to_jsonb(NEW),
            NEW.updated_by,
            (SELECT name FROM user_profiles WHERE id = NEW.updated_by),
            'Record updated'
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        PERFORM log_financial_audit(
            TG_TABLE_NAME,
            OLD.id,
            'delete',
            to_jsonb(OLD),
            NULL,
            NULL,
            NULL,
            'Record deleted'
        );
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Apply triggers to financial tables
CREATE TRIGGER financial_audit_trigger
    BEFORE INSERT OR UPDATE OR DELETE ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION trigger_financial_audit();

CREATE TRIGGER financial_audit_trigger
    BEFORE INSERT OR UPDATE OR DELETE ON journal_entry_items
    FOR EACH ROW EXECUTE FUNCTION trigger_financial_audit();

CREATE TRIGGER financial_audit_trigger
    BEFORE INSERT OR UPDATE OR DELETE ON accounts
    FOR EACH ROW EXECUTE FUNCTION trigger_financial_audit();

CREATE TRIGGER financial_audit_trigger
    BEFORE INSERT OR UPDATE OR DELETE ON cash_surplus
    FOR EACH ROW EXECUTE FUNCTION trigger_financial_audit();

CREATE TRIGGER financial_audit_trigger
    BEFORE INSERT OR UPDATE OR DELETE ON daily_reconciliation
    FOR EACH ROW EXECUTE FUNCTION trigger_financial_audit();

-- =============================================
-- Sample Data for Chart of Accounts
-- =============================================

-- Insert sample fiscal year
INSERT INTO fiscal_years (year, start_date, end_date, is_active) VALUES
(2026, '2026-01-01', '2026-12-31', true);

-- Insert sample accounting periods
INSERT INTO accounting_periods (fiscal_year_id, period_name, period_number, start_date, end_date) VALUES
((SELECT id FROM fiscal_years WHERE year = 2026), 'January', 1, '2026-01-01', '2026-01-31'),
((SELECT id FROM fiscal_years WHERE year = 2026), 'February', 2, '2026-02-01', '2026-02-29'),
((SELECT id FROM fiscal_years WHERE year = 2026), 'March', 3, '2026-03-01', '2026-03-31');

-- Insert sample currencies
INSERT INTO currencies (code, name, symbol, is_default, exchange_rate) VALUES
('NAD', 'Namibian Dollar', '$', true, 1.000000),
('USD', 'US Dollar', '$', false, 0.054000),
('ZAR', 'South African Rand', 'R', false, 1.000000);

-- Insert sample chart of accounts
INSERT INTO chart_of_accounts (account_code, account_name, account_name_ar, account_type, level, balance_type, normal_balance, initial_balance, branch_id) VALUES
-- Assets
('1101', 'Accounts Receivable', 'المدينون', 'asset', 1, 'debit', 'debit', 0, NULL),
('1102', 'Cash', 'النقدية', 'asset', 1, 'debit', 'debit', 0, NULL),
('1103', 'Bank', 'البنوك', 'asset', 1, 'debit', 'debit', 0, NULL),
('1104', 'Petty Cash', 'صندوق صغير', 'asset', 1, 'debit', 'debit', 0, NULL),
('1201', 'Inventory', 'المخزون', 'asset', 1, 'debit', 'debit', 0, NULL),
('1202', 'Inventory - Raw Materials', 'مخزون المواد الخام', 'asset', 2, 'debit', 'debit', 0, NULL),
('1203', 'Inventory - Finished Goods', 'مخزون المنتجات النهائية', 'asset', 2, 'debit', 'debit', 0, NULL),

-- Liabilities
('2101', 'Accounts Payable', 'الدائنون', 'liability', 1, 'credit', 'credit', 0, NULL),
('2102', 'Loans Payable', 'قروض مستحقة', 'liability', 1, 'credit', 'credit', 0, NULL),
('2103', 'Accrued Expenses', 'المصروفات المستحقة', 'liability', 1, 'credit', 'credit', 0, NULL),

-- Equity
('3101', 'Capital', 'رأس المال', 'equity', 1, 'credit', 'credit', 0, NULL),
('3102', 'Retained Earnings', 'الأرباح المحتجزة', 'equity', 1, 'credit', 'credit', 0, NULL),
('3103', 'Current Year Earnings', 'أرباح السنة الجارية', 'equity', 1, 'credit', 'credit', 0, NULL),

-- Revenue
('4101', 'Sales Revenue', 'مبيعات', 'revenue', 1, 'credit', 'credit', 0, NULL),
('4102', 'Sales Revenue - Cash', 'مبيعات نقدية', 'revenue', 2, 'credit', 'credit', 0, NULL),
('4103', 'Sales Revenue - Installment', 'مبيعات بالتقسيط', 'revenue', 2, 'credit', 'credit', 0, NULL),
('4104', 'Interest Income', 'دخل الفوائد', 'revenue', 1, 'credit', 'credit', 0, NULL),

-- Expenses
('5101', 'Cost of Goods Sold', 'تكلفة البضاعة المباعة', 'expense', 1, 'debit', 'debit', 0, NULL),
('5102', 'Purchases', 'المشتريات', 'expense', 1, 'debit', 'debit', 0, NULL),
('5201', 'Rent Expense', 'إيجار', 'expense', 1, 'debit', 'debit', 0, NULL),
('5202', 'Utilities', 'مرافق', 'expense', 1, 'debit', 'debit', 0, NULL),
('5203', 'Salaries and Wages', 'الرواتب والأجور', 'expense', 1, 'debit', 'debit', 0, NULL),
('5204', 'Marketing and Advertising', 'التسويق والإعلان', 'expense', 1, 'debit', 'debit', 0, NULL),
('5205', 'Office Supplies', 'مكتبة', 'expense', 1, 'debit', 'debit', 0, NULL),
('5206', 'Bank Fees', 'رسوم البنوك', 'expense', 1, 'debit', 'debit', 0, NULL),
('5207', 'Insurance', 'تأمين', 'expense', 1, 'debit', 'debit', 0, NULL),
('5208', 'Maintenance', 'صيانة', 'expense', 1, 'debit', 'debit', 0, NULL),
('5209', 'Travel and Entertainment', 'سفر وتسلية', 'expense', 1, 'debit', 'debit', 0, NULL),
('5210', 'Miscellaneous Expenses', 'مصروفات متنوعة', 'expense', 1, 'debit', 'debit', 0, NULL),

-- Contra Revenue
('4450', 'Change to Customer', 'الفرق للعميل', 'contra_revenue', 1, 'debit', 'debit', 0, NULL),

-- Contra Expense
('5450', 'Purchase Discounts', 'خصومات المشتريات', 'contra_expense', 1, 'credit', 'credit', 0, NULL);

-- Insert sample payment methods
INSERT INTO payment_methods (name, name_ar, code, description, ledger_account_id) VALUES
('Cash', 'نقدية', 'CASH', 'Cash payments', (SELECT id FROM chart_of_accounts WHERE account_code = '1102')),
('Visa Card', 'بطاقة فيزا', 'VISA', 'Visa card payments', (SELECT id FROM chart_of_accounts WHERE account_code = '1103')),
('Bank Transfer', 'تحويل بنكي', 'TRANSFER', 'Bank transfer payments', (SELECT id FROM chart_of_accounts WHERE account_code = '1103')),
('Mobile Wallet', 'محفظة محمولة', 'WALLET', 'Mobile wallet payments', (SELECT id FROM chart_of_accounts WHERE account_code = '1103')),
('Installment', 'تقسيط', 'INSTALLMENT', 'Installment payments', (SELECT id FROM chart_of_accounts WHERE account_code = '1101'));

-- Insert sample tax rates
INSERT INTO tax_rates (name, name_ar, rate, is_default, is_active) VALUES
('VAT', 'ضريبة القيمة المضافة', 0.1500, true, true),
('Sales Tax', 'ضريبة المبيعات', 0.1000, false, false);

-- =============================================
-- Views for Reporting
-- =============================================

-- View for trial balance
CREATE VIEW trial_balance AS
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
LEFT JOIN accounts a ON 
    a.chart_of_account_id = coa.id AND
    a.branch_id = (SELECT id FROM stores WHERE is_default = true) AND
    a.fiscal_year_id = (SELECT id FROM fiscal_years WHERE is_active = true) AND
    a.period_id = (SELECT id FROM accounting_periods WHERE is_closed = false AND fiscal_year_id = (SELECT id FROM fiscal_years WHERE is_active = true))
WHERE coa.is_active = true
ORDER BY coa.account_code;

-- View for cash surplus report
CREATE VIEW cash_surplus_report AS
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
    cs.resolved_at
FROM cash_surplus cs
JOIN sales s ON s.id = cs.sale_id
JOIN customers c ON c.id = cs.customer_id
WHERE cs.status = 'active'
ORDER BY cs.created_at DESC;

-- View for daily reconciliation report
CREATE VIEW daily_reconciliation_report AS
SELECT 
    dr.id,
    dr.reconciliation_date,
    s.name_en as branch_name,
    u1.name as cashier_name,
    u2.name as supervisor_name,
    dr.opening_balance,
    dr.system_calculated_amount,
    dr.actual_remitted_amount,
    dr.difference_amount,
    dr.difference_percentage,
    dr.status,
    dr.notes
FROM daily_reconciliation dr
JOIN stores s ON s.id = dr.branch_id
LEFT JOIN user_profiles u1 ON u1.id = dr.cashier_id
LEFT JOIN user_profiles u2 ON u2.id = dr.supervisor_id
ORDER BY dr.reconciliation_date DESC;

-- View for financial audit trail
CREATE VIEW financial_audit_report AS
SELECT 
    fat.id,
    fat.table_name,
    fat.record_id,
    fat.action,
    fat.user_name,
    fat.timestamp,
    fat.description,
    fat.ip_address
FROM financial_audit_trail fat
ORDER BY fat.timestamp DESC;

-- =============================================
-- Row Level Security (RLS)
-- =============================================

ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entry_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_surplus ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_reconciliation ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_audit_trail ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Journal entries are viewable" ON journal_entries FOR SELECT TO authenticated USING (true);
CREATE POLICY "Journal entries are insertable" ON journal_entries FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Journal entries are updatable" ON journal_entries FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Journal entry items are viewable" ON journal_entry_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Journal entry items are insertable" ON journal_entry_items FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Accounts are viewable" ON accounts FOR SELECT TO authenticated USING (true);
CREATE POLICY "Cash surplus are viewable" ON cash_surplus FOR SELECT TO authenticated USING (true);
CREATE POLICY "Daily reconciliation are viewable" ON daily_reconciliation FOR SELECT TO authenticated USING (true);
CREATE POLICY "Financial audit trail is viewable" ON financial_audit_trail FOR SELECT TO authenticated USING (true);

-- Grant permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

SELECT 'Accounting system schema created successfully!' as status;