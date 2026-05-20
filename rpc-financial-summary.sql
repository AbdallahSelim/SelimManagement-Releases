-- Function to calculate the financial summary for a store within a date range
-- It returns all the required financial data including opening balance
DROP FUNCTION IF EXISTS calculate_financial_data(UUID, DATE, DATE);

CREATE OR REPLACE FUNCTION calculate_financial_data(
    p_store_id UUID,
    p_date_from DATE,
    p_date_to DATE
)
RETURNS JSONB AS $$
DECLARE
    v_result JSONB;
    
    -- Historical (before date_from)
    v_hist_sales DECIMAL(15,2) := 0;
    v_hist_inst_down DECIMAL(15,2) := 0;
    v_hist_collections DECIMAL(15,2) := 0;
    v_hist_expenses DECIMAL(15,2) := 0;
    v_hist_returns DECIMAL(15,2) := 0;
    v_hist_handovers DECIMAL(15,2) := 0;
    v_opening_balance DECIMAL(15,2) := 0;

    -- Current Period
    v_drawer_sales DECIMAL(15,2) := 0;
    v_bank_sales DECIMAL(15,2) := 0;
    
    v_inst_down_drawer DECIMAL(15,2) := 0;
    v_inst_down_bank DECIMAL(15,2) := 0;
    
    v_drawer_collections DECIMAL(15,2) := 0;
    v_bank_collections DECIMAL(15,2) := 0;
    
    v_expenses DECIMAL(15,2) := 0;
    v_returns DECIMAL(15,2) := 0;
    v_handovers DECIMAL(15,2) := 0;
BEGIN
    ---------------------------------------------------------
    -- 1. HISTORICAL DATA (Opening Balance calculation)
    -- All drawer (cash-like) transactions BEFORE p_date_from
    ---------------------------------------------------------

    -- 1.1 Historical Sales (cash-like, not installment)
    SELECT COALESCE(SUM(s.total_amount), 0) INTO v_hist_sales
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.status = 'completed' 
      AND s.sale_type != 'installment'
      AND s.created_at < p_date_from::timestamp
      AND (pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')));

    -- 1.2 Historical Installment Down Payments (cash-like)
    SELECT COALESCE(SUM(s.down_payment), 0) INTO v_hist_inst_down
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.sale_type = 'installment'
      AND s.created_at < p_date_from::timestamp
      AND (pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')));

    -- 1.3 Historical Collections (cash-like)
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_hist_collections
    FROM installment_payments ip
    LEFT JOIN installments i ON ip.installment_id = i.id
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(ip.payment_method, 'cash')) = LOWER(pm.name)
    WHERE COALESCE(ip.store_id, i.store_id) = p_store_id
      AND ip.payment_date < p_date_from::timestamp
      AND (pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(ip.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')));

    -- 1.4 Historical Expenses (all approved)
    SELECT COALESCE(SUM(e.amount), 0) INTO v_hist_expenses
    FROM expenses e
    WHERE e.store_id = p_store_id
      AND e.expense_date < p_date_from::timestamp
      AND e.status = 'approved';

    -- 1.5 Historical Returns
    SELECT COALESCE(SUM(sr.total_amount), 0) INTO v_hist_returns
    FROM sales_returns sr
    WHERE sr.store_id = p_store_id
      AND sr.created_at < p_date_from::timestamp;

    -- 1.6 Historical Handovers (accepted)
    SELECT COALESCE(SUM(h.amount), 0) INTO v_hist_handovers
    FROM cash_handovers h
    WHERE h.store_id = p_store_id
      AND h.handover_date < p_date_from::timestamp
      AND h.status = 'accepted';

    -- Calculate Opening Balance
    v_opening_balance := v_hist_sales + v_hist_inst_down + v_hist_collections - v_hist_expenses - v_hist_returns - v_hist_handovers;


    ---------------------------------------------------------
    -- 2. CURRENT PERIOD DATA
    -- Transactions BETWEEN p_date_from AND p_date_to
    ---------------------------------------------------------

    -- 2.1 Sales (cash-like vs bank)
    SELECT 
        COALESCE(SUM(CASE WHEN pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN pm.type = 'bank' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) NOT IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.total_amount ELSE 0 END), 0)
    INTO v_drawer_sales, v_bank_sales
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.status = 'completed' 
      AND s.sale_type != 'installment'
      AND s.created_at >= p_date_from::timestamp 
      AND s.created_at < (p_date_to + interval '1 day')::timestamp;

    -- 2.2 Installment Down Payments (cash-like vs bank)
    SELECT 
        COALESCE(SUM(CASE WHEN pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.down_payment ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN pm.type = 'bank' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) NOT IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.down_payment ELSE 0 END), 0)
    INTO v_inst_down_drawer, v_inst_down_bank
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.sale_type = 'installment'
      AND s.created_at >= p_date_from::timestamp 
      AND s.created_at < (p_date_to + interval '1 day')::timestamp;

    -- 2.3 Collections (cash-like vs bank)
    SELECT 
        COALESCE(SUM(CASE WHEN pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(ip.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN pm.type = 'bank' OR (pm.type IS NULL AND LOWER(COALESCE(ip.payment_method, 'cash')) NOT IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN ip.amount ELSE 0 END), 0)
    INTO v_drawer_collections, v_bank_collections
    FROM installment_payments ip
    LEFT JOIN installments i ON ip.installment_id = i.id
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(ip.payment_method, 'cash')) = LOWER(pm.name)
    WHERE COALESCE(ip.store_id, i.store_id) = p_store_id
      AND ip.payment_date >= p_date_from::timestamp AND ip.payment_date < (p_date_to + interval '1 day')::timestamp;

    -- 2.4 Expenses (all approved)
    SELECT COALESCE(SUM(e.amount), 0) INTO v_expenses
    FROM expenses e
    WHERE e.store_id = p_store_id
      AND e.expense_date >= p_date_from::timestamp AND e.expense_date < (p_date_to + interval '1 day')::timestamp
      AND e.status = 'approved';

    -- 2.5 Returns
    SELECT COALESCE(SUM(sr.total_amount), 0) INTO v_returns
    FROM sales_returns sr
    WHERE sr.store_id = p_store_id
      AND sr.created_at >= p_date_from::timestamp AND sr.created_at < (p_date_to + interval '1 day')::timestamp;

    -- 2.6 Handovers (accepted)
    SELECT COALESCE(SUM(h.amount), 0) INTO v_handovers
    FROM cash_handovers h
    WHERE h.store_id = p_store_id
      AND h.handover_date >= p_date_from::timestamp AND h.handover_date < (p_date_to + interval '1 day')::timestamp
      AND h.status = 'accepted';

    ---------------------------------------------------------
    -- 3. RETURN DATA AS JSON
    ---------------------------------------------------------
    v_result := jsonb_build_object(
        'total_cash_sales', v_drawer_sales,
        'total_transfer_sales', v_bank_sales,
        'total_card_sales', 0,
        'total_installdown_payments', v_inst_down_drawer + v_inst_down_bank,
        'total_collections', v_drawer_collections + v_bank_collections,
        'total_expenses', v_expenses,
        'total_returns', v_returns,
        'total_handed_over', v_handovers,
        'opening_balance', v_opening_balance,
        'drawer_total', v_drawer_sales + v_inst_down_drawer + v_drawer_collections,
        'bank_total', v_bank_sales + v_inst_down_bank + v_bank_collections,
        'drawer_collections', v_drawer_collections,
        'bank_collections', v_bank_collections,
        'inst_down_drawer', v_inst_down_drawer,
        'inst_down_bank', v_inst_down_bank
    );

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
