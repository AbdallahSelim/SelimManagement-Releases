# Comprehensive ERP System - Complete Guide

## System Overview

This is a complete retail/inventory management ERP system built with React + Supabase. The system supports multiple users who can sell products, collect installment payments, track expenses, and reconcile daily cash deposits.

---

## Key Features

### 1. **Multi-User Sales System**
- Each employee can create sales (cash or installment)
- Sales are tracked with `created_by` field linking to the employee
- Payment methods: Cash, Card, Transfer

### 2. **Installment Collection**
- Employees can collect installment payments
- Each payment is tracked with `received_by` field
- Multiple payment methods supported

### 3. **Expense Tracking**
- Employees can record business expenses
- Categories: Rent, Salaries, Utilities, Supplies, etc.
- Expenses are linked to stores and employees

### 4. **Employee Daily Report (اليومية)**
- Shows daily summary per employee
- Calculates: Cash Sales + Collections - Expenses = Expected Deposit
- Tracks actual deposit vs expected
- Shows deficit/surplus (العجز/الزيادة)

### 5. **Daily Reconciliation**
- Compare system amounts vs actual cash received
- Track discrepancies per employee per store
- Status: Pending, Reconciled, Discrepancy, Approved

---

## Database Setup

### Step 1: Run the Employee Tracking Schema

Execute the SQL file `employee-tracking-schema.sql` in your Supabase SQL Editor:

```sql
-- This adds:
-- 1. created_by and employee_name columns to sales table
-- 2. received_by and received_by_name columns to installment_payments
-- 3. created_by and employee_name columns to expenses
-- 4. daily_reconciliation table
-- 5. calculate_daily_reconciliation() function
-- 6. record_actual_deposit() function
```

### Step 2: Verify Tables Exist

Make sure these tables exist:
- `sales` - with `created_by` and `employee_name` columns
- `installment_payments` - with `received_by` and `received_by_name` columns
- `expenses` - with `created_by` and `employee_name` columns
- `daily_reconciliation` - for tracking daily deposits
- `stores` - for multi-store support
- `user_profiles` - for employee list

---

## How Each Feature Works

### **Sales Flow**

1. Employee logs in
2. Goes to **Sales** page
3. Creates a sale (cash or installment)
4. System automatically records:
   - `created_by` = employee's user ID
   - `employee_name` = employee's name
   - `store_id` = selected store

### **Installment Collection Flow**

1. Employee goes to **Installments** page
2. Views pending installments
3. Records payment
4. System automatically records:
   - `received_by` = employee's user ID
   - `received_by_name` = employee's name

### **Expense Recording Flow**

1. Employee goes to **Expenses** page
2. Clicks "Add Expense"
3. Enters: Category, Amount, Description, Store, Date
4. System records:
   - `created_by` = employee's user ID
   - `employee_name` = employee's name

### **Employee Daily Report Flow**

1. Manager/Admin goes to **Employee Daily Report** page
2. Selects date, employee (optional), store (optional)
3. System calculates per employee:
   - **Cash Sales**: Total cash sales made
   - **Card Sales**: Total card sales made
   - **Collections**: Total installment payments received
   - **Expenses**: Total approved expenses
   - **Expected Deposit**: Cash Sales + Cash Collections - Expenses
   - **Actual Deposit**: What was actually deposited
   - **Difference**: Actual - Expected (positive = surplus, negative = deficit)

### **Recording Actual Deposit**

1. In Employee Daily Report, click on a row
2. Enter the actual amount deposited
3. System calculates difference
4. Status updates:
   - **Reconciled**: Difference = 0 (or within NAD 1)
   - **Discrepancy**: Difference ≠ 0

---

## Formulas

### Expected Deposit Calculation
```
Expected Deposit = Cash Sales + Cash Collections - Expenses
```

### Difference Calculation
```
Difference = Actual Deposit - Expected Deposit
```

### Status Logic
- **Reconciled**: |Difference| ≤ NAD 1.00
- **Discrepancy**: |Difference| > NAD 1.00
- **Pending**: Not yet reconciled

---

## Pages Overview

| Page | Purpose | Who Uses It |
|------|---------|-------------|
| Dashboard | Overview of system | Everyone |
| Sales | Create sales invoices | Employees |
| Installments | Track installment plans | Employees |
| Expenses | Record business expenses | Employees |
| Employee Daily Report | Daily reconciliation per employee | Managers/Admins |
| Reports | Business analytics | Managers/Admins |
| Products | Manage inventory | Admins |
| Customers | Manage customer database | Everyone |
| Purchases | Record purchases | Admins |
| Settings | System configuration | Admins |

---

## Multi-Store Support

The system supports multiple stores:
- Each sale is linked to a store
- Each expense is linked to a store
- Daily reports can filter by store
- Stock is tracked per store

---

## Currency

All amounts are in **NAD (Namibian Dollar)**

---

## Security

- Row Level Security (RLS) enabled on all tables
- Users can only see data they have permission to access
- Authentication required for all operations
- Service role key used for admin operations

---

## Troubleshooting

### "No Data Found" in Employee Daily Report

**Causes:**
1. No sales/expenses recorded for selected date
2. `created_by` field not populated in sales
3. Employee filter too restrictive

**Solutions:**
1. Make sure sales are created through the Sales page (not directly in database)
2. Check that `created_by` is set when creating sales
3. Try selecting "All Employees" and "All Stores"

### Expenses Not Showing

**Causes:**
1. Expense status is not "approved"
2. Date filter excludes the expense

**Solutions:**
1. Set expense status to "approved"
2. Check date range in filters

### Installment Payments Not Tracked

**Causes:**
1. `received_by` field not populated
2. Payments recorded outside the system

**Solutions:**
1. Record payments through the Installments page
2. Run the SQL migration to add `received_by` column

---

## Next Steps for Enhancement

1. **Print Reports**: Add PDF export for daily reports
2. **Email Notifications**: Alert managers of discrepancies
3. **Mobile App**: Native mobile app for field sales
4. **Advanced Analytics**: More detailed business intelligence
5. **Multi-Currency**: Support for multiple currencies
6. **API Integration**: Connect with accounting software

---

## Support

For issues or questions:
1. Check the troubleshooting section above
2. Review the SQL schema files in the `erp-system/` directory
3. Check browser console for error messages
4. Verify Supabase connection and permissions

---

## File Structure

```
erp-system/
├── src/
│   ├── pages/
│   │   ├── Sales.tsx              # Sales management
│   │   ├── Installments.tsx       # Installment tracking
│   │   ├── Expenses.tsx           # Expense management
│   │   ├── EmployeeDailyReport.tsx # Daily reconciliation
│   │   ├── Reports.tsx            # Business reports
│   │   └── ...                    # Other pages
│   ├── components/
│   │   ├── Sidebar.tsx            # Navigation
│   │   ├── Layout.tsx             # Page layout
│   │   └── ...                    # Other components
│   └── context/
│       └── AuthContext.tsx        # Authentication
├── employee-tracking-schema.sql   # Database schema
└── COMPREHENSIVE_SYSTEM_GUIDE.md  # This file
```

---

**System Version**: 1.0  
**Last Updated**: 2024  
**Currency**: NAD (Namibian Dollar)  
**Language**: English
