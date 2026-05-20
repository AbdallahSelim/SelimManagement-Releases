-- =============================================
-- Complete Employee Management Schema v2
-- Positions, Bonuses, Deductions, Attendance,
-- Performance Reviews, Documents, Salary History, Audit
-- =============================================

-- 1. EMPLOYEE POSITIONS
CREATE TABLE IF NOT EXISTS employee_positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    base_salary_min DECIMAL(12,2) DEFAULT 0,
    base_salary_max DECIMAL(12,2) DEFAULT 0,
    commission_weight DECIMAL(5,2) DEFAULT 1.00,
    requires_manager BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. SALARY HISTORY
CREATE TABLE IF NOT EXISTS salary_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    previous_salary DECIMAL(12,2) DEFAULT 0,
    new_salary DECIMAL(12,2) NOT NULL,
    change_type VARCHAR(50) NOT NULL CHECK (change_type IN ('hire', 'raise', 'deduction', 'promotion', 'demotion', 'adjustment')),
    reason TEXT,
    changed_by UUID,
    effective_date DATE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_salary_history_employee ON salary_history(employee_id);

-- 3. EMPLOYEE BONUSES
CREATE TABLE IF NOT EXISTS employee_bonuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    bonus_type VARCHAR(50) NOT NULL CHECK (bonus_type IN ('performance', 'commission_topup', 'holiday', 'referral', 'overtime', 'other')),
    amount DECIMAL(12,2) NOT NULL,
    currency VARCHAR(10) DEFAULT 'NAD',
    reason TEXT,
    approved_by UUID,
    approval_status VARCHAR(20) DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'paid', 'cancelled')),
    paid_at TIMESTAMP WITH TIME ZONE,
    bonus_date DATE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employee_bonuses_employee ON employee_bonuses(employee_id);

-- 4. EMPLOYEE DEDUCTIONS
CREATE TABLE IF NOT EXISTS employee_deductions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    deduction_type VARCHAR(50) NOT NULL CHECK (deduction_type IN ('stock_shortage', 'cash_deficit', 'advance', 'loan', 'penalty', 'other')),
    amount DECIMAL(12,2) NOT NULL,
    currency VARCHAR(10) DEFAULT 'NAD',
    reason TEXT,
    approved_by UUID,
    approval_status VARCHAR(20) DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'waived', 'collected', 'cancelled')),
    collected_at TIMESTAMP WITH TIME ZONE,
    deduction_date DATE NOT NULL,
    installment_count INTEGER DEFAULT 1,
    installment_amount DECIMAL(12,2) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employee_deductions_employee ON employee_deductions(employee_id);

-- 5. EMPLOYEE ATTENDANCE
CREATE TABLE IF NOT EXISTS employee_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id),
    attendance_date DATE NOT NULL,
    clock_in TIMESTAMP WITH TIME ZONE,
    clock_out TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'late', 'half_day', 'leave', 'holiday')),
    late_minutes INTEGER DEFAULT 0,
    notes TEXT,
    recorded_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(employee_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_employee_attendance_employee ON employee_attendance(employee_id);
CREATE INDEX IF NOT EXISTS idx_employee_attendance_date ON employee_attendance(attendance_date);

-- 6a. EMPLOYEE FIELD TRIPS (Marketing / External Visits)
CREATE TABLE IF NOT EXISTS employee_field_trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id),
    trip_type VARCHAR(50) NOT NULL CHECK (trip_type IN ('marketing', 'delivery', 'meeting', 'client_visit', 'supplier_visit', 'other')),
    destination VARCHAR(255) NOT NULL,
    purpose TEXT,
    client_name VARCHAR(200),
    client_phone VARCHAR(20),
    departure_time TIMESTAMP WITH TIME ZONE NOT NULL,
    return_time TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'cancelled')),
    notes TEXT,
    result_notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emp_field_trips_employee ON employee_field_trips(employee_id);
CREATE INDEX IF NOT EXISTS idx_emp_field_trips_date ON employee_field_trips(departure_time);

-- 7. EMPLOYEE LEAVE REQUESTS
CREATE TABLE IF NOT EXISTS employee_leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type VARCHAR(50) NOT NULL CHECK (leave_type IN ('annual', 'sick', 'personal', 'maternity', 'paternity', 'unpaid', 'other')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    total_days INTEGER NOT NULL,
    reason TEXT,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    approved_by UUID,
    approved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employee_leave_employee ON employee_leave_requests(employee_id);

-- 7. EMPLOYEE PERFORMANCE REVIEWS
CREATE TABLE IF NOT EXISTS employee_performance_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    reviewer_id UUID,
    review_type VARCHAR(20) NOT NULL CHECK (review_type IN ('monthly', 'quarterly', 'annual', 'probation')),
    review_date DATE NOT NULL,
    review_period_start DATE NOT NULL,
    review_period_end DATE NOT NULL,
    sales_target DECIMAL(12,2) DEFAULT 0,
    sales_achieved DECIMAL(12,2) DEFAULT 0,
    achievement_pct DECIMAL(5,2) DEFAULT 0,
    sales_performance_rating INTEGER CHECK (sales_performance_rating >= 1 AND sales_performance_rating <= 10),
    customer_service_rating INTEGER CHECK (customer_service_rating >= 1 AND customer_service_rating <= 10),
    teamwork_rating INTEGER CHECK (teamwork_rating >= 1 AND teamwork_rating <= 10),
    punctuality_rating INTEGER CHECK (punctuality_rating >= 1 AND punctuality_rating <= 10),
    overall_rating DECIMAL(4,2),
    strengths TEXT,
    areas_for_improvement TEXT,
    reviewer_notes TEXT,
    employee_feedback TEXT,
    status VARCHAR(20) DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'acknowledged')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emp_reviews_employee ON employee_performance_reviews(employee_id);

-- 8. EMPLOYEE DOCUMENTS
CREATE TABLE IF NOT EXISTS employee_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL CHECK (document_type IN ('contract', 'id_copy', 'cv', 'certificate', 'police_clearance', 'medical', 'other')),
    document_name VARCHAR(200) NOT NULL,
    file_url TEXT,
    file_type VARCHAR(50),
    file_size INTEGER,
    notes TEXT,
    uploaded_by UUID,
    expires_at DATE,
    is_verified BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employee_documents_employee ON employee_documents(employee_id);

-- 9. EMPLOYEE AUDIT LOG
CREATE TABLE IF NOT EXISTS employee_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    action_type VARCHAR(50) NOT NULL,
    field_name VARCHAR(100),
    old_value TEXT,
    new_value TEXT,
    changed_by UUID,
    change_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_emp_audit_employee ON employee_audit_log(employee_id);
CREATE INDEX IF NOT EXISTS idx_emp_audit_date ON employee_audit_log(change_date);

-- 10. PAYROLL TABLE
CREATE TABLE IF NOT EXISTS payroll (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    base_salary DECIMAL(12,2) NOT NULL DEFAULT 0,
    commission_amount DECIMAL(12,2) DEFAULT 0,
    bonus_amount DECIMAL(12,2) DEFAULT 0,
    overtime_amount DECIMAL(12,2) DEFAULT 0,
    gross_pay DECIMAL(12,2) DEFAULT 0,
    deduction_total DECIMAL(12,2) DEFAULT 0,
    tax_deduction DECIMAL(12,2) DEFAULT 0,
    net_pay DECIMAL(12,2) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'draft' CHECK (status IN ('draft', 'calculated', 'approved', 'paid', 'cancelled')),
    payment_date DATE,
    payment_method VARCHAR(50),
    paid_by UUID,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(employee_id, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS idx_payroll_employee ON payroll(employee_id);
CREATE INDEX IF NOT EXISTS idx_payroll_period ON payroll(period_start, period_end);

-- =============================================
-- !!! FIXED: PROPER RLS POLICIES !!!
-- =============================================

-- Enable RLS
ALTER TABLE employee_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE salary_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_bonuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_field_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_performance_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any (to avoid conflicts)
DROP POLICY IF EXISTS "emp_positions_all" ON employee_positions;
DROP POLICY IF EXISTS "salary_history_all" ON salary_history;
DROP POLICY IF EXISTS "emp_bonuses_all" ON employee_bonuses;
DROP POLICY IF EXISTS "emp_deductions_all" ON employee_deductions;
DROP POLICY IF EXISTS "emp_attendance_all" ON employee_attendance;
DROP POLICY IF EXISTS "emp_field_trips_all" ON employee_field_trips;
DROP POLICY IF EXISTS "emp_leave_all" ON employee_leave_requests;
DROP POLICY IF EXISTS "emp_reviews_all" ON employee_performance_reviews;
DROP POLICY IF EXISTS "emp_documents_all" ON employee_documents;
DROP POLICY IF EXISTS "emp_audit_all" ON employee_audit_log;
DROP POLICY IF EXISTS "payroll_all" ON payroll;

-- Create policies for all operations (authenticated users can do everything)
CREATE POLICY "emp_positions_all" ON employee_positions FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "salary_history_all" ON salary_history FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_bonuses_all" ON employee_bonuses FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_deductions_all" ON employee_deductions FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_attendance_all" ON employee_attendance FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_field_trips_all" ON employee_field_trips FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_leave_all" ON employee_leave_requests FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_reviews_all" ON employee_performance_reviews FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_documents_all" ON employee_documents FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "emp_audit_all" ON employee_audit_log FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "payroll_all" ON payroll FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- =============================================
-- DEFAULT POSITIONS DATA
-- =============================================
INSERT INTO employee_positions (name_en, name_ar, code, description, base_salary_min, base_salary_max, commission_weight, requires_manager) VALUES
    ('Store Manager', 'مدير المتجر', 'MGR', 'Manages store operations and team', 8000, 15000, 4.00, false),
    ('Sales Associate', 'مندوب مبيعات', 'SA', 'Handles sales and customer service', 3000, 7000, 3.00, false),
    ('Cashier', 'كاشير', 'CASH', 'Handles cash transactions', 2500, 5000, 2.00, false),
    ('Assistant Manager', 'مساعد مدير', 'ASST_MGR', 'Assists store manager with operations', 5000, 10000, 3.50, false),
    ('Stock Keeper', 'أمين مستودع', 'STOCK', 'Manages inventory and stock', 2500, 4500, 1.00, false),
    ('Security Guard', 'حارس أمن', 'SEC', 'Ensures store security', 2000, 3500, 1.00, true)
ON CONFLICT (code) DO NOTHING;

-- =============================================
-- UPDATE employees TABLE
-- =============================================
ALTER TABLE employees ADD COLUMN IF NOT EXISTS position_id UUID REFERENCES employee_positions(id);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(200);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(20);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(50);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_branch VARCHAR(100);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS tax_id VARCHAR(50);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS contract_type VARCHAR(50) DEFAULT 'permanent' CHECK (contract_type IN ('permanent', 'contract', 'probation', 'intern', 'temporary'));
ALTER TABLE employees ADD COLUMN IF NOT EXISTS profile_image_url TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS overtime_rate DECIMAL(5,2) DEFAULT 1.50;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS vacation_balance DECIMAL(5,1) DEFAULT 0;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS sick_leave_balance DECIMAL(5,1) DEFAULT 0;

ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_position_check;

-- =============================================
-- FUNCTION: Calculate payroll for an employee
-- =============================================
CREATE OR REPLACE FUNCTION calculate_employee_payroll(
    p_employee_id UUID,
    p_period_start DATE,
    p_period_end DATE
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
    v_employee RECORD;
    v_base_salary DECIMAL(12,2);
    v_commission DECIMAL(12,2) := 0;
    v_bonuses DECIMAL(12,2) := 0;
    v_deductions DECIMAL(12,2) := 0;
    v_gross DECIMAL(12,2);
    v_net DECIMAL(12,2);
    v_payroll_id UUID;
BEGIN
    SELECT * INTO v_employee FROM employees WHERE id = p_employee_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found'; END IF;

    v_base_salary := v_employee.base_salary;

    SELECT COALESCE(SUM(amount), 0) INTO v_bonuses
    FROM employee_bonuses
    WHERE employee_id = p_employee_id
        AND approval_status = 'approved'
        AND bonus_date BETWEEN p_period_start AND p_period_end;

    SELECT COALESCE(SUM(amount), 0) INTO v_deductions
    FROM employee_deductions
    WHERE employee_id = p_employee_id
        AND approval_status = 'approved'
        AND deduction_date BETWEEN p_period_start AND p_period_end;

    SELECT COALESCE(SUM(net_commission), 0) INTO v_commission
    FROM commission_calculations
    WHERE employee_id = p_employee_id
        AND status IN ('approved', 'paid');

    v_gross := v_base_salary + v_commission + v_bonuses;
    v_net := GREATEST(v_gross - v_deductions, 0);

    INSERT INTO payroll (employee_id, period_start, period_end, base_salary, commission_amount, bonus_amount, gross_pay, deduction_total, net_pay, status)
    VALUES (p_employee_id, p_period_start, p_period_end, v_base_salary, v_commission, v_bonuses, v_gross, v_deductions, v_net, 'calculated')
    ON CONFLICT (employee_id, period_start, period_end)
    DO UPDATE SET base_salary = EXCLUDED.base_salary, commission_amount = EXCLUDED.commission_amount, bonus_amount = EXCLUDED.bonus_amount, gross_pay = EXCLUDED.gross_pay, deduction_total = EXCLUDED.deduction_total, net_pay = EXCLUDED.net_pay, status = 'calculated', updated_at = NOW()
    RETURNING id INTO v_payroll_id;

    RETURN v_payroll_id;
END;
$$;
