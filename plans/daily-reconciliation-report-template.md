# Daily Reconciliation Report Template Specification

## Document Overview

| Property | Value |
|----------|-------|
| Document Type | Report Specification |
| Version | 1.0 |
| Date | 2026-03-18 |
| Status | Final |
| Related Modules | Accounting, Daily Collections, Reconciliation |

---

## 1. Executive Summary

This document specifies the **Daily Reconciliation Report** for a multi-branch ERP accounting system. The report compares what the system calculated should have been collected versus what cashiers actually remitted, enabling financial accountability and error detection.

### 1.1 Key Objectives

- **Variance Detection**: Identify differences between system-calculated and actual amounts
- **Payment Method Breakdown**: Track Cash, Card, Bank Transfer, and Mobile Wallet separately
- **Approval Workflow**: Document verification and approval chain
- **Audit Trail**: Maintain complete record of all reconciliation activities

### 1.2 Report Flow Diagram

```mermaid
graph TD
    A[Daily Sales & Collections] --> B[System Calculates Totals]
    B --> C[Cashier Submits Actual Amount]
    C --> D{Compare System vs Actual}
    D -->|Match| E[Mark as Balanced]
    D -->|Mismatch| F[Flag Discrepancy]
    E --> G[Supervisor Review]
    F --> G
    G --> H{Approved?}
    H -->|Yes| I[Manager Final Approval]
    H -->|No| J[Return to Cashier]
    I --> K[Archive Report]
```

---

## 2. Report Header Section

### 2.1 Header Components

| Component | Type | Required | Description |
|-----------|------|----------|-------------|
| Report Title | Text | Yes | "Daily Reconciliation Report" |
| Company Logo | Image | No | Company branding |
| Branch Name | Dropdown/Select | Yes | Selected branch for report |
| Report Date | Date Picker | Yes | Single date or date range |
| Date From | Date Picker | Yes | Start of reporting period |
| Date To | Date Picker | Yes | End of reporting period |
| Cashier/User | Dropdown/Select | No | Filter by specific cashier |
| Generated Timestamp | Auto | Yes | Report generation date/time |
| Report ID | Auto | Yes | Unique identifier |

### 2.2 Header Layout

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  [Logo]                          DAILY RECONCILIATION REPORT              │
│                                                                             │
│  Branch: [Katutura Store ▼]      Period: 2026-03-15 to 2026-03-15        │
│  Cashier: [All Cashiers ▼]       Generated: 2026-03-15 14:30:00          │
│                                                                             │
│  Report ID: REC-20260315-KAT-001                                           │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Executive Summary Section

### 3.1 Summary Metrics

| Metric | Field Name | Data Type | Calculation |
|--------|------------|-----------|-------------|
| Total System Amount | `system_total` | DECIMAL(15,2) | SUM of all system calculated amounts |
| Total Actual Amount | `actual_total` | DECIMAL(15,2) | SUM of all actual remitted amounts |
| Total Difference | `total_difference` | DECIMAL(15,2) | actual_total - system_total |
| Overall Status | `overall_status` | Enum | balanced/discrepancy/pending_review |
| Transaction Count | `transaction_count` | INTEGER | COUNT of all transactions |

### 3.2 Status Determination Logic

```typescript
type ReconciliationStatus = 'balanced' | 'discrepancy' | 'pending_review';

function determineStatus(
  systemTotal: number,
  actualTotal: number,
  tolerancePercent: number = 0.01
): ReconciliationStatus {
  const difference = actualTotal - systemTotal;
  const percentDifference = Math.abs(difference / systemTotal) * 100;
  
  if (difference === 0) return 'balanced';
  if (percentDifference <= tolerancePercent) return 'balanced';
  if (systemTotal === 0 && actualTotal === 0) return 'balanced';
  return 'discrepancy';
}
```

### 3.3 Summary Display

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           EXECUTIVE SUMMARY                                 │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────────┐│
│  │   SYSTEM AMOUNT     │  │   ACTUAL AMOUNT     │  │   DIFFERENCE        ││
│  │                     │  │                     │  │                     ││
│  │   N$ 45,230.00     │  │   N$ 44,980.00      │  │   N$ -250.00        ││
│  │                     │  │                     │  │   🔴 SHORTAGE       ││
│  └─────────────────────┘  └─────────────────────┘  └─────────────────────┘│
│                                                                             │
│  Transaction Count: 127        Status: ⚠️ DISCREPANCY                     │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Detailed Breakdown by Payment Method

### 4.1 Payment Method Columns

| Payment Method | System Field | Actual Field | Difference Field |
|----------------|--------------|--------------|------------------|
| Cash | `system_cash_sales` | `actual_cash_remitted` | `cash_difference` |
| Card | `system_card_sales` | `actual_card_remitted` | `card_difference` |
| Bank Transfer | `system_transfer_sales` | `actual_transfer_remitted` | `transfer_difference` |
| Mobile Wallet | `system_wallet_sales` | `actual_wallet_remitted` | `wallet_difference` |
| Installment | `system_installment_collections` | N/A | N/A |

### 4.2 Payment Method Table

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      BREAKDOWN BY PAYMENT METHOD                            │
├──────────────────┬──────────────┬──────────────┬──────────────┬────────────┤
│ Payment Method   │ System (N$)  │ Actual (N$)  │ Difference   │ Status     │
├──────────────────┼──────────────┼──────────────┼──────────────┼────────────┤
│ Cash             │  25,430.00   │  25,180.00   │  -250.00     │ 🔴 Short   │
│ Card             │  12,500.00   │  12,500.00  │     0.00     │ 🟢 Match   │
│ Bank Transfer    │   5,800.00   │   5,800.00  │     0.00     │ 🟢 Match   │
│ Mobile Wallet    │   1,500.00   │   1,500.00  │     0.00     │ 🟢 Match   │
├──────────────────┼──────────────┼──────────────┼──────────────┼────────────┤
│ TOTAL            │  45,230.00   │  44,980.00  │  -250.00     │ 🔴 Short   │
└──────────────────┴──────────────┴──────────────┴──────────────┴────────────┘
```

### 4.3 Color Coding Rules

| Condition | Color | Background | Meaning |
|-----------|-------|------------|---------|
| Difference = 0 | Green (#10B981) | Green-50 | Perfect match |
| Difference > 0 | Green (#10B981) | Green-50 | Surplus (overage) |
| Difference < 0 | Red (#EF4444) | Red-50 | Shortage |
| Not Applicable | Gray (#6B728) | Gray-50 | No comparison |

---

## 5. Transaction-Level Detail

### 5.1 Transaction Table Columns

| Column | Field | Type | Width | Format |
|--------|-------|------|-------|--------|
| Transaction ID | `id` | UUID | 80px | Auto-generated |
| Invoice Number | `invoice_number` | VARCHAR(50) | 120px | INV-YYYYMMDD-XXXX |
| Time | `created_at` | TIMESTAMP | 100px | HH:MM:SS |
| Payment Method | `payment_method` | ENUM | 100px | Icon + Text |
| System Amount | `system_amount` | DECIMAL | 120px | N$ XX,XXX.XX |
| Actual Amount | `actual_amount` | DECIMAL | 120px | N$ XX,XXX.XX |
| Difference | `difference` | DECIMAL | 100px | N$ X,XXX.XX |
| Status | `status` | ENUM | 100px | Badge |
| Actions | N/A | Buttons | 80px | View/Edit |

### 5.2 Transaction Table Sample

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         TRANSACTION DETAILS                                 │
├───────┬───────────────┬────────┬────────┬───────────┬───────────┬────────┤
│ ID    │ Invoice      │ Time   │ Method │ System    │ Actual    │ Diff   │
├───────┼───────────────┼────────┼────────┼───────────┼───────────┼────────┤
│ tx001 │ INV-2026...  │ 09:15  │ 💵Cash │  1,250.00 │  1,250.00 │  0.00  │
│ tx002 │ INV-2026...  │ 09:32  │ 💳Card │    580.00 │    580.00 │  0.00  │
│ tx003 │ INV-2026...  │ 10:05  │ 💵Cash │    750.00 │    700.00 │ -50.00 │
│ tx004 │ INV-2026...  │ 10:18  │ 📱Wallet│   320.00 │   320.00  │  0.00  │
│ tx005 │ INV-2026...  │ 11:45  │ 💵Cash │  2,100.00 │  2,100.00 │  0.00  │
├───────┴───────────────┴────────┴────────┴───────────┴───────────┴────────┤
│                    Showing 1-25 of 127  [Prev] 1 2 3... [Next]           │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Status Badge Styles

| Status | Color | Icon | Description |
|--------|-------|------|-------------|
| Matched | Green (#10B981) | ✓ | System matches actual |
| Discrepancy | Red (#EF4444) | ⚠️ | Variance detected |
| Pending | Amber (#F59E0B) | ⏳ | Awaiting verification |
| Adjusted | Blue (#3B82F6) | 🔧 | Manually adjusted |

---

## 6. Variance Analysis Section

### 6.1 Variance Summary

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           VARIANCE ANALYSIS                                 │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  SHORTAGES (Actual < System) - Total: N$ 250.00                           │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │ Transaction    │ Invoice    │ Method  │ System  │ Actual │ Shortage ││
│  ├────────────────┼────────────┼─────────┼─────────┼────────┼──────────┤│
│  │ tx003         │ INV-2026.. │ Cash    │ 750.00  │ 700.00 │  -50.00  ││
│  │ tx012         │ INV-2026.. │ Cash    │ 500.00  │ 400.00 │ -100.00  ││
│  │ tx045         │ INV-2026.. │ Cash    │ 300.00  │ 200.00 │ -100.00  ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                                                             │
│  SURPLUSES (Actual > System) - Total: N$ 0.00                             │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │ No surplus transactions                                                ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                                                             │
│  ZERO VARIANCE - Count: 124 transactions                                   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 6.2 Variance Calculation Formulas

```typescript
interface VarianceAnalysis {
  // Individual transaction variance
  transactionVariance: number;
  
  // Payment method totals
  cashVariance: number;
  cardVariance: number;
  transferVariance: number;
  walletVariance: number;
  
  // Aggregated variance
  totalVariance: number;
  variancePercentage: number;
}

// Formulas
const cashVariance = actualCashRemitted - systemCashSales;
const cardVariance = actualCardRemitted - systemCardSales;
const transferVariance = actualTransferRemitted - systemTransferSales;
const walletVariance = actualWalletRemitted - systemWalletSales;

const totalVariance = cashVariance + cardVariance + transferVariance + walletVariance;
const variancePercentage = (totalVariance / systemTotal) * 100;
```

---

## 7. Approval Workflow Section

### 7.1 Workflow Stages

| Stage | Role | Action | Required |
|-------|------|--------|----------|
| 1 | Cashier | Prepare/Submit | Yes |
| 2 | Supervisor | Verify | Yes |
| 3 | Manager | Approve/Finalize | Optional |

### 7.2 Approval Section Display

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         APPROVAL WORKFLOW                                   │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────────┐ │
│  │   PREPARED BY       │  │   VERIFIED BY      │  │   APPROVED BY      │ │
│  │   (Cashier)        │  │   (Supervisor)     │  │   (Manager)        │ │
│  ├─────────────────────┤  ├─────────────────────┤  ├─────────────────────┤ │
│  │ Name: John Doe     │  │ Name: Sarah Smith  │  │ Name: Mike Johnson │ │
│  │ Date: 2026-03-15  │  │ Date: 2026-03-15   │  │ Date: 2026-03-16   │ │
│  │ Time: 14:30        │  │ Time: 15:45        │  │ Time: 09:00        │ │
│  │                     │  │                     │  │                     │ │
│  │ [Signature]        │  │ [Signature]        │  │ [Signature]        │ │
│  │ _________________  │  │ _________________  │  │ _________________  │ │
│  └─────────────────────┘  └─────────────────────┘  └─────────────────────┘ │
│                                                                             │
│  Notes: Cash shortage of N$250.00 - investigating drawer shortage         │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 7.3 Database Fields for Approval

| Field | Type | Description |
|-------|------|-------------|
| `prepared_by` | UUID | Cashier user ID |
| `prepared_at` | TIMESTAMP | Submission timestamp |
| `verified_by` | UUID | Supervisor user ID |
| `verified_at` | TIMESTAMP | Verification timestamp |
| `approved_by` | UUID | Manager user ID |
| `approved_at` | TIMESTAMP | Approval timestamp |
| `approval_notes` | TEXT | Optional notes |
| `rejection_reason` | TEXT | If rejected |

---

## 8. Filter Parameters

### 8.1 Filter Controls

| Filter | Type | Required | Default | Options |
|--------|------|----------|---------|---------|
| Date From | Date Picker | Yes | Today - 30 days | Any valid date |
| Date To | Date Picker | Yes | Today | Any valid date |
| Branch | Dropdown | Yes | All branches | Branch list |
| User/Cashier | Dropdown | No | All users | User list |
| Payment Method | Multi-select | No | All methods | Cash, Card, Transfer, Wallet |
| Status | Dropdown | No | All | Balanced, Discrepancy, Pending |

### 8.2 Filter UI Layout

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  FILTERS                                                                       │
│  ┌────────────┐  ┌────────────┐  ┌─────────────┐  ┌──────────┐  ┌──────┐ │
│  │ Date From  │  │ Date To    │  │ Branch      │  │ Cashier  │  │Status│ │
│  │ 2026-03-01 │  │ 2026-03-15 │  │ Katutura ▼  │  │ All  ▼   │  │All ▼ │ │
│  └────────────┘  └────────────┘  └─────────────┘  └──────────┘  └──────┘ │
│                                                                             │
│  Payment Method: [✓] Cash [✓] Card [✓] Transfer [✓] Wallet                 │
│                                                                             │
│  [Generate Report]  [Reset Filters]  [Save as Default]                    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 8.3 Filter Persistence

- Store filter preferences in localStorage
- Allow saving named filter presets
- Include filters in report header for audit

---

## 9. Data Source Tables

### 9.1 Primary Tables

| Table Name | Description | Key Fields |
|------------|-------------|-------------|
| `daily_collections` | Aggregated daily collections | branch_id, user_id, payment_method_id, collection_date |
| `reconciliation_records` | Reconciliation details | All calculated amounts and differences |
| `payments` | Individual payment records | sale_id, payment_method, amount |
| `sales` | Sales transactions | invoice_number, store_id, total_amount |
| `journal_entries` | GL entries for verification | entry_date, branch_id, total_debit |
| `users` | User/cashier information | full_name, role |
| `stores` | Branch information | name_en, address |
| `payment_methods` | Payment method configuration | name, code, is_active |

### 9.2 Existing Schema Reference

Based on [`accounting-system-schema-enhanced.sql`](erp-system/accounting-system-schema-enhanced.sql):

```sql
-- Key tables already exist
TABLE daily_collections;
TABLE reconciliation_records;
TABLE payment_methods;
TABLE stores;
TABLE user_profiles;
```

### 9.3 New View for Report

```sql
CREATE OR REPLACE VIEW daily_reconciliation_detail AS
SELECT 
    rr.id as reconciliation_id,
    rr.reconciliation_date,
    st.name_en as branch_name,
    up.full_name as cashier_name,
    
    -- System amounts
    rr.system_cash_sales,
    rr.system_card_sales,
    rr.system_transfer_sales,
    rr.system_wallet_sales,
    rr.system_installment_collections,
    rr.system_total_collected,
    
    -- Actual amounts
    rr.actual_cash_remitted,
    rr.actual_card_remitted,
    rr.actual_transfer_remitted,
    rr.actual_wallet_remitted,
    rr.actual_total_remitted,
    
    -- Differences
    rr.cash_difference,
    rr.card_difference,
    rr.transfer_difference,
    rr.wallet_difference,
    rr.total_difference,
    rr.difference_percentage,
    
    -- Status
    rr.status,
    rr.notes,
    rr.created_at
FROM reconciliation_records rr
LEFT JOIN stores st ON st.id = rr.branch_id
LEFT JOIN user_profiles up ON up.id = rr.cashier_id
ORDER BY rr.reconciliation_date DESC, st.name_en;
```

---

## 10. SQL Query Structure

### 10.1 Main Report Query

```sql
-- Daily Reconciliation Report Query
-- Parameters: p_branch_id, p_date_from, p_date_to, p_user_id, p_payment_method

SELECT 
    -- Header info
    rr.reconciliation_date,
    st.name_en AS branch_name,
    up.full_name AS cashier_name,
    
    -- Executive summary
    rr.system_total_collected AS system_amount,
    rr.actual_total_remitted AS actual_amount,
    rr.total_difference,
    rr.difference_percentage,
    rr.status AS overall_status,
    
    -- Payment method breakdown
    rr.system_cash_sales,
    rr.actual_cash_remitted AS cash_actual,
    rr.cash_difference AS cash_variance,
    
    rr.system_card_sales,
    rr.actual_card_remitted AS card_actual,
    rr.card_difference AS card_variance,
    
    rr.system_transfer_sales,
    rr.actual_transfer_remitted AS transfer_actual,
    rr.transfer_difference AS transfer_variance,
    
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
    ($1::UUID IS NULL OR rr.branch_id = $1)
    AND rr.reconciliation_date BETWEEN $2 AND $3
    AND ($4::UUID IS NULL OR rr.cashier_id = $4)

ORDER BY rr.reconciliation_date DESC;
```

### 10.2 Transaction-Level Detail Query

```sql
-- Transaction details for reconciliation
SELECT 
    s.id AS transaction_id,
    s.invoice_number,
    s.created_at AS transaction_time,
    s.payment_method,
    s.total_amount AS system_amount,
    s.paid_amount AS actual_amount,
    CASE 
        WHEN s.paid_amount = s.total_amount THEN 0
        ELSE s.paid_amount - s.total_amount
    END AS difference,
    CASE 
        WHEN s.paid_amount = s.total_amount THEN 'matched'
        ELSE 'discrepancy'
    END AS status
FROM sales s
WHERE 
    s.store_id = $1
    AND DATE(s.created_at) = $2
    AND s.status != 'cancelled'
ORDER BY s.created_at;
```

### 10.3 Variance Analysis Query

```sql
-- Variance analysis by payment method
SELECT 
    pm.name AS payment_method,
    COALESCE(SUM(CASE WHEN s.payment_method = 'cash' THEN s.total_amount ELSE 0 END), 0) AS system_cash,
    COALESCE(SUM(CASE WHEN s.payment_method = 'card' THEN s.total_amount ELSE 0 END), 0) AS system_card,
    COALESCE(SUM(CASE WHEN s.payment_method = 'transfer' THEN s.total_amount ELSE 0 END), 0) AS system_transfer,
    COALESCE(SUM(CASE WHEN s.payment_method = 'wallet' THEN s.total_amount ELSE 0 END), 0) AS system_wallet,
    COUNT(*) AS transaction_count
FROM sales s
LEFT JOIN payment_methods pm ON pm.code = UPPER(s.payment_method)
WHERE s.store_id = $1 AND DATE(s.created_at) = $2
GROUP BY pm.name;
```

---

## 11. Sample Report Output

### 11.1 Complete Report Example

```
================================================================================
                        DAILY RECONCILIATION REPORT
================================================================================

BRANCH: Katutura Store                    PERIOD: March 15, 2026
CASHIER: John Doe                         REPORT ID: REC-20260315-KAT-001
GENERATED: 2026-03-15 14:30:00

--------------------------------------------------------------------------------
                            EXECUTIVE SUMMARY
--------------------------------------------------------------------------------

    SYSTEM TOTAL:        N$ 45,230.00
    ACTUAL TOTAL:        N$ 44,980.00
    DIFFERENCE:         N$ -250.00    🔴 SHORTAGE
    
    TRANSACTIONS:       127
    STATUS:             ⚠️ DISCREPANCY

--------------------------------------------------------------------------------
                      BREAKDOWN BY PAYMENT METHOD
--------------------------------------------------------------------------------

    CASH:               System: N$ 25,430.00  |  Actual: N$ 25,180.00  |  Diff: -N$250.00 🔴
    CARD:               System: N$ 12,500.00  |  Actual: N$ 12,500.00  |  Diff: N$ 0.00   🟢
    BANK TRANSFER:      System: N$  5,800.00  |  Actual: N$  5,800.00  |  Diff: N$ 0.00   🟢
    MOBILE WALLET:     System: N$  1,500.00  |  Actual: N$  1,500.00  |  Diff: N$ 0.00   🟢

--------------------------------------------------------------------------------
                            VARIANCE ANALYSIS
--------------------------------------------------------------------------------

    SHORTAGES (N$ 250.00):
    - Transaction INV-20260315-003: N$ 50.00 shortage
    - Transaction INV-20260315-012: N$100.00 shortage
    - Transaction INV-20260315-045: N$100.00 shortage
    
    SURPLUSES: None
    
    MATCHED TRANSACTIONS: 124

--------------------------------------------------------------------------------
                            APPROVAL WORKFLOW
--------------------------------------------------------------------------------

    PREPARED BY:     John Doe        DATE: 2026-03-15    TIME: 14:30
    VERIFIED BY:    Sarah Smith     DATE: 2026-03-15    TIME: 15:45
    APPROVED BY:    Mike Johnson    DATE: 2026-03-16    TIME: 09:00

    NOTES: Cash shortage of N$250.00 under investigation. Cashier acknowledged.

================================================================================
```

---

## 12. Export Options

### 12.1 Supported Formats

| Format | Use Case | Features |
|--------|----------|----------|
| PDF | Official records, printing | Formatted, paginated, signed |
| Excel | Further analysis | Raw data, pivot-ready |
| CSV | Data import/export | Lightweight, universal |
| Print | Physical copy | Optimized layout |

### 12.2 PDF Export Features

- Company letterhead
- Watermark for "DRAFT" or "FINAL"
- Digital signatures embedded
- Page numbers
- Filter summary in header
- Approval section with signature lines

### 12.3 Excel Export Features

- Separate sheets: Summary, Details, Variance, Transactions
- Raw data in tabular format
- Filter values included
- Formulas preserved

---

## 13. Interactive Features

### 13.1 Drill-Down Capabilities

| Level | Action | Result |
|-------|--------|--------|
| Summary → Payment Method | Click amount | Expand to show method breakdown |
| Payment Method → Transactions | Click count | Show transaction list |
| Transaction → Details | Click row | Show full transaction details |

### 13.2 Expand/Collapse Behavior

```
[+] Click to expand: Payment Method Breakdown
    ├── Cash: N$ 25,430.00 → N$ 25,180.00 (-250.00)
    ├── Card: N$ 12,500.00 → N$ 12,500.00 (0.00)
    ├── Transfer: N$ 5,800.00 → N$ 5,800.00 (0.00)
    └── Wallet: N$ 1,500.00 → N$ 1,500.00 (0.00)
```

### 13.3 Quick Actions

| Action | Location | Description |
|--------|----------|-------------|
| Print Report | Header | Open print dialog |
| Export | Header | Show export options menu |
| Refresh | Header | Reload report data |
| Save Filter | Filters | Save current filter as preset |
| New Reconciliation | Actions | Start new reconciliation |

---

## 14. Component Specifications

### 14.1 Report Summary Card

```typescript
interface ReportSummaryCardProps {
  label: string;
  value: number;
  format?: 'currency' | 'number' | 'percent';
  variant?: 'default' | 'positive' | 'negative' | 'neutral';
  icon?: ReactNode;
}
```

### 14.2 Payment Method Row

```typescript
interface PaymentMethodRowProps {
  method: PaymentMethod;
  systemAmount: number;
  actualAmount: number;
  difference: number;
  onClick?: () => void;
}
```

### 14.3 Variance Table

```typescript
interface VarianceTableProps {
  shortages: Transaction[];
  surpluses: Transaction[];
  matched: number;
  onTransactionClick?: (id: string) => void;
}
```

---

## 15. Implementation Notes

### 15.1 Performance Considerations

- Cache reconciliation data for 5 minutes
- Use pagination for transaction lists (>100 records)
- Lazy load transaction details on expand
- Pre-calculate summaries in database

### 15.2 Error Handling

- Show loading skeleton during fetch
- Display friendly error with retry option
- Handle empty states with helpful message
- Validate date ranges before query

### 15.3 Accessibility Requirements

- All tables keyboard navigable
- Screen reader labels for icons
- Color not sole indicator (always paired with text)
- Focus indicators visible

---

## 16. Related Documents

| Document | Path |
|----------|------|
| Database Schema | [`accounting-system-schema-enhanced.sql`](erp-system/accounting-system-schema-enhanced.sql) |
| Installment Collection UI | [`installment-collection-screen-ux-spec.md`](erp-system/plans/installment-collection-screen-ux-spec.md) |
| Reports Page | [`Reports.tsx`](erp-system/src/pages/Reports.tsx) |

---

## 17. Appendix: Field Reference

### Reconciliation Records Table Fields

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key |
| `branch_id` | UUID | Foreign key to stores |
| `reconciliation_date` | DATE | Date of reconciliation |
| `cashier_id` | UUID | User who prepared |
| `supervisor_id` | UUID | User who verified |
| `system_cash_sales` | DECIMAL(15,2) | Calculated cash total |
| `system_card_sales` | DECIMAL(15,2) | Calculated card total |
| `system_transfer_sales` | DECIMAL(15,2) | Calculated transfer total |
| `system_wallet_sales` | DECIMAL(15,2) | Calculated wallet total |
| `system_installment_collections` | DECIMAL(15,2) | Installment payments |
| `system_total_collected` | DECIMAL(15,2) | Sum of all system amounts |
| `actual_cash_remitted` | DECIMAL(15,2) | Actual cash handed over |
| `actual_card_remitted` | DECIMAL(15,2) | Actual card receipts |
| `actual_transfer_remitted` | DECIMAL(15,2) | Actual transfer receipts |
| `actual_wallet_remitted` | DECIMAL(15,2) | Actual wallet receipts |
| `actual_total_remitted` | DECIMAL(15,2) | Sum of all actual amounts |
| `cash_difference` | DECIMAL(15,2) | Cash variance |
| `card_difference` | DECIMAL(15,2) | Card variance |
| `transfer_difference` | DECIMAL(15,2) | Transfer variance |
| `wallet_difference` | DECIMAL(15,2) | Wallet variance |
| `total_difference` | DECIMAL(15,2) | Total variance |
| `difference_percentage` | DECIMAL(5,2) | Variance as percentage |
| `status` | VARCHAR(20) | pending/reconciled/discrepancy |
| `notes` | TEXT | Additional notes |
| `prepared_by` | UUID | Cashier user ID |
| `prepared_at` | TIMESTAMP | Submission time |
| `verified_by` | UUID | Supervisor user ID |
| `verified_at` | TIMESTAMP | Verification time |
| `approved_by` | UUID | Manager user ID |
| `approved_at` | TIMESTAMP | Approval time |
| `created_at` | TIMESTAMP | Record creation |
| `updated_at` | TIMESTAMP | Last modification |

---

*End of Document*
