-- New RPC for complete Daily Reconciliation with Opening Balances, Returns, and Store/Employee grouping

CREATE OR REPLACE FUNCTION get_daily_reconciliation(
    p_date DATE,
    p_group_by VARCHAR(20) DEFAULT 'employee', -- 'employee' or 'store'
    p_store_id UUID DEFAULT NULL,
    p_employee_id UUID DEFAULT NULL
)
RETURNS TABLE (
    entity_id UUID,          -- Could be employee_id or store_id
    entity_name TEXT,        -- Employee name or Store name
    opening_balance NUMERIC,
    cash_sales NUMERIC,
    card_sales NUMERIC,
    transfer_sales NUMERIC,
    installment_sales NUMERIC,
    total_sales NUMERIC,
    cash_collections NUMERIC,
    card_collections NUMERIC,
    transfer_collections NUMERIC,
    total_collections NUMERIC,
    total_expenses NUMERIC,
    total_returns NUMERIC,
    actual_deposit NUMERIC,    -- Handovers today
    expected_deposit NUMERIC,  -- Cash Sales + Cash Collections - Expenses - Returns
    closing_balance NUMERIC,   -- Opening + Expected - Actual Deposit
    status TEXT
) AS $$
BEGIN
    RETURN QUERY
    WITH targets AS (
        -- Determine if we are returning rows per employee or per store
        SELECT 
            u.id as entity_id, 
            COALESCE(u.full_name, u.email, 'Employee') as entity_name 
        FROM user_profiles u 
        WHERE p_group_by = 'employee' 
          AND (p_employee_id IS NULL OR u.id = p_employee_id)
        UNION ALL
        SELECT 
            s.id as entity_id, 
            s.name_en as entity_name 
        FROM stores s 
        WHERE p_group_by = 'store' 
          AND (p_store_id IS NULL OR s.id = p_store_id)
    ),
    historical_data AS (
        -- Calculate opening balance (all cash inward - outward BEFORE p_date)
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN s.created_by ELSE s.store_id END as e_id,
            SUM(CASE WHEN s.payment_method = 'cash' THEN s.total_amount ELSE 0 END) as hist_cash_sales
        FROM sales s WHERE DATE(s.created_at) < p_date AND s.status = 'completed' GROUP BY 1
    ),
    hist_collections AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN ip.received_by ELSE ip.store_id END as e_id,
            SUM(CASE WHEN ip.payment_method = 'cash' THEN ip.amount ELSE 0 END) as hist_cash_coll
        FROM installment_payments ip WHERE ip.payment_date < p_date GROUP BY 1
    ),
    hist_expenses AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN e.created_by ELSE e.store_id END as e_id,
            SUM(e.amount) as hist_exp
        FROM expenses e WHERE e.expense_date < p_date AND e.status = 'approved' GROUP BY 1
    ),
    hist_returns AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN r.returned_by ELSE r.store_id END as e_id,
            SUM(r.total_amount) as hist_ret
        FROM sales_returns r WHERE DATE(r.created_at) < p_date GROUP BY 1
    ),
    hist_handovers AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN h.employee_id ELSE h.store_id END as e_id,
            SUM(h.amount) as hist_hand
        FROM cash_handovers h WHERE h.handover_date < p_date GROUP BY 1
    ),
    -- TODAY's Data
    today_sales AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN s.created_by ELSE s.store_id END as e_id,
            SUM(CASE WHEN s.payment_method = 'cash' THEN s.total_amount ELSE 0 END) as t_cash_sales,
            SUM(CASE WHEN s.payment_method = 'card' THEN s.total_amount ELSE 0 END) as t_card_sales,
            SUM(CASE WHEN s.payment_method = 'transfer' THEN s.total_amount ELSE 0 END) as t_transfer_sales,
            SUM(CASE WHEN s.sale_type = 'installment' THEN s.total_amount ELSE 0 END) as t_installment_sales,
            SUM(s.total_amount) as t_total_sales
        FROM sales s 
        WHERE DATE(s.created_at) = p_date AND s.status = 'completed'
        GROUP BY 1
    ),
    today_collections AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN ip.received_by ELSE ip.store_id END as e_id,
            SUM(CASE WHEN ip.payment_method = 'cash' THEN ip.amount ELSE 0 END) as t_cash_coll,
            SUM(CASE WHEN ip.payment_method = 'card' THEN ip.amount ELSE 0 END) as t_card_coll,
            SUM(CASE WHEN ip.payment_method = 'transfer' THEN ip.amount ELSE 0 END) as t_transfer_coll,
            SUM(ip.amount) as t_total_coll
        FROM installment_payments ip 
        WHERE ip.payment_date = p_date
        GROUP BY 1
    ),
    today_expenses AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN e.created_by ELSE e.store_id END as e_id,
            SUM(e.amount) as t_exp
        FROM expenses e 
        WHERE e.expense_date = p_date AND e.status = 'approved'
        GROUP BY 1
    ),
    today_returns AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN r.returned_by ELSE r.store_id END as e_id,
            SUM(r.total_amount) as t_ret
        FROM sales_returns r 
        WHERE DATE(r.created_at) = p_date
        GROUP BY 1
    ),
    today_handovers AS (
        SELECT 
            CASE WHEN p_group_by = 'employee' THEN h.employee_id ELSE h.store_id END as e_id,
            SUM(h.amount) as t_hand
        FROM cash_handovers h 
        WHERE h.handover_date = p_date
        GROUP BY 1
    )
    SELECT 
        t.entity_id,
        t.entity_name,
        -- Opening Balance Calculation
        COALESCE(hs.hist_cash_sales, 0) + COALESCE(hc.hist_cash_coll, 0) 
        - COALESCE(he.hist_exp, 0) - COALESCE(hr.hist_ret, 0) - COALESCE(hh.hist_hand, 0) as opening_balance,
        -- Today Sales
        COALESCE(ts.t_cash_sales, 0) as cash_sales,
        COALESCE(ts.t_card_sales, 0) as card_sales,
        COALESCE(ts.t_transfer_sales, 0) as transfer_sales,
        COALESCE(ts.t_installment_sales, 0) as installment_sales,
        COALESCE(ts.t_total_sales, 0) as total_sales,
        -- Today Collections
        COALESCE(tc.t_cash_coll, 0) as cash_collections,
        COALESCE(tc.t_card_coll, 0) as card_collections,
        COALESCE(tc.t_transfer_coll, 0) as transfer_collections,
        COALESCE(tc.t_total_coll, 0) as total_collections,
        -- Today Expenses & Returns
        COALESCE(te.t_exp, 0) as total_expenses,
        COALESCE(tr.t_ret, 0) as total_returns,
        -- Today Handovers (Actual Deposit)
        COALESCE(th.t_hand, 0) as actual_deposit,
        -- Expected Deposit from TODAY's activity only
        COALESCE(ts.t_cash_sales, 0) + COALESCE(tc.t_cash_coll, 0) - COALESCE(te.t_exp, 0) - COALESCE(tr.t_ret, 0) as expected_deposit,
        -- Closing Balance (Opening + Expected - Actual)
        (COALESCE(hs.hist_cash_sales, 0) + COALESCE(hc.hist_cash_coll, 0) - COALESCE(he.hist_exp, 0) - COALESCE(hr.hist_ret, 0) - COALESCE(hh.hist_hand, 0))
        + (COALESCE(ts.t_cash_sales, 0) + COALESCE(tc.t_cash_coll, 0) - COALESCE(te.t_exp, 0) - COALESCE(tr.t_ret, 0))
        - COALESCE(th.t_hand, 0) as closing_balance,
        -- Status
        'reconciled'::TEXT as status
    FROM targets t
    LEFT JOIN historical_data hs ON hs.e_id = t.entity_id
    LEFT JOIN hist_collections hc ON hc.e_id = t.entity_id
    LEFT JOIN hist_expenses he ON he.e_id = t.entity_id
    LEFT JOIN hist_returns hr ON hr.e_id = t.entity_id
    LEFT JOIN hist_handovers hh ON hh.e_id = t.entity_id
    LEFT JOIN today_sales ts ON ts.e_id = t.entity_id
    LEFT JOIN today_collections tc ON tc.e_id = t.entity_id
    LEFT JOIN today_expenses te ON te.e_id = t.entity_id
    LEFT JOIN today_returns tr ON tr.e_id = t.entity_id
    LEFT JOIN today_handovers th ON th.e_id = t.entity_id
    WHERE 
        -- Only return rows that have SOME activity ever
        COALESCE(hs.hist_cash_sales, 0) > 0 OR COALESCE(ts.t_cash_sales, 0) > 0 OR 
        COALESCE(hc.hist_cash_coll, 0) > 0 OR COALESCE(tc.t_cash_coll, 0) > 0 OR
        COALESCE(he.hist_exp, 0) > 0 OR COALESCE(te.t_exp, 0) > 0 OR
        COALESCE(hh.hist_hand, 0) > 0 OR COALESCE(th.t_hand, 0) > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_daily_reconciliation TO authenticated;
SELECT 'SUCCESS: Advanced Daily Reconciliation RPC Created!' as status;
