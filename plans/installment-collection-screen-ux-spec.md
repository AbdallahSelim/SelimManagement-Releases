# Installment Collection Screen - UI/UX Specification

## 1. Screen Overview

### Purpose
A POS-optimized screen for cashiers to quickly find and process installment payments in a multi-branch ERP accounting system.

### Design Philosophy
- **Speed First**: Every interaction optimized for < 3 second task completion
- **Minimal Cognitive Load**: Clear visual hierarchy, obvious next actions
- **Error Prevention**: Confirmation for large amounts, clear validation feedback

---

## 2. Screen Layout & Structure

### 2.1 Layout Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ HEADER BAR (Fixed - 64px)                                                  │
│ [Branch: Katutura] [User: John D.] [Date: 2026-03-18]          [⚙ Settings]│
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │ SEARCH & FILTER SECTION (Collapsible - 120px)                      │    │
│  │ ┌─────────────────────────────┐ ┌──────────┐ ┌──────────┐ ┌─────┐  │    │
│  │ │ 🔍 Search by Invoice/Cust  │ │ Status ▼ │ │ Due Date▼│ │Clear│  │    │
│  │ └─────────────────────────────┘ └──────────┘ └──────────┘ └─────┘  │    │
│  │ [All] [Pending] [Overdue] [Due Today] [Partial]                   │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │ STATS SUMMARY BAR (80px)                                             │    │
│  │ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌─────────────┐  │    │
│  │ │  Total   │ │ Pending  │ │ Overdue  │ │ Due Today│ │ Outstanding│  │    │
│  │ │   156    │ │    89    │ │    23    │ │    12    │ │  NAD 45,000│  │    │
│  │ └──────────┘ └──────────┘ └──────────┘ └──────────┘ └─────────────┘  │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │ RESULTS TABLE (Flexible Height - Virtual Scroll)                    │    │
│  │ ┌───────┬──────────┬────────┬─────────┬─────────┬────────┬────────┐ │    │
│  │ │Invoice│ Customer │  Due   │ Amount  │ Amount  │Balance │Status │ │    │
│  │ │       │          │  Date  │  Due    │  Paid   │        │       │ │    │
│  │ ├───────┼──────────┼────────┼─────────┼────────┼────────┼────────┤ │    │
│  │ │N00001 │ John D.  │ Mar 20 │ 500.00  │  0.00  │ 500.00 │ 🟡 PEN │ │    │
│  │ │N00002 │ Mary S.  │ Mar 18 │ 750.00  │ 250.00 │ 500.00 │ 🟠 PRT │ │    │
│  │ │N00003 │ Peter K. │ Mar 15 │ 300.00  │ 300.00 │   0.00 │ 🟢 PAD │ │    │
│  │ │N00004 │ Jane M.  │ Mar 10 │ 600.00  │ 600.00 │   0.00 │ 🔴 OVR │ │    │
│  │ └───────┴──────────┴────────┴─────────┴────────┴────────┴────────┘ │    │
│  │                                                                          │
│  │ [Prev] Page 1 of 12 [Next]        Showing 1-25 of 312                  │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
├─────────────────────────────────────────────────────────────────────────────┤
│ ACTION PANEL (Slide-in from Right - 400px width)                           │
│ ┌──────────────────────────────────────────────────────────────────────┐    │
│ │  CUSTOMER: John Doe                        Invoice: N00001            │    │
│ │  Phone: +264 81 123 4567                  Total: NAD 5,000.00       │    │
│ │───────────────────────────────────────────────────────────────────── │    │
│ │  PAYMENT DETAILS                                                      │    │
│ │  ┌─────────────────────────────────────────────────────────────┐     │    │
│ │  │ Amount Due: NAD 500.00    │ Amount Paid: NAD 0.00          │     │    │
│ │  │ Remaining: NAD 500.00     │ Monthly Payment: NAD 500.00    │     │    │
│ │  └─────────────────────────────────────────────────────────────┘     │    │
│ │                                                                       │    │
│ │  ┌─────────────────────────────────────────────────────────────┐     │    │
│ │  │ Enter Amount: [500.00                    ] Quick: [Full]   │     │    │
│ │  │ Payment Method: [Cash ▼] [Card] [Transfer] [Mobile]        │     │    │
│ │  │ Reference #: [____________]                                 │     │    │
│ │  └─────────────────────────────────────────────────────────────┘     │    │
│ │                                                                       │    │
│ │  [Process Payment]  [Cancel]  [Print Receipt]                       │    │
│ └──────────────────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Component Breakdown

#### Header Bar (64px height)
- **Left Section**: Branch name badge, Current date/time
- **Center Section**: Page title "Installment Collection"
- **Right Section**: User avatar + name dropdown, Quick actions menu

#### Search & Filter Section
1. **Primary Search Input**
   - Placeholder: "Search by Invoice #, Customer Name, Phone, or ID..."
   - Auto-focus on page load (keyboard accessible)
   - Debounced search (300ms delay)
   - Clear button (X) when has value

2. **Status Filter Dropdown**
   - Options: All, Pending, Partially Paid, Paid, Overdue
   - Multi-select capability
   - Badge showing count per status

3. **Due Date Filter Dropdown**
   - Options: All, Overdue, Due Today, Due This Week, Due This Month

4. **Quick Filter Pills**
   - Horizontal scrollable on mobile
   - Toggle buttons: All | Pending | Overdue | Due Today | Partial
   - Active state highlighted with accent color

#### Stats Summary Bar
- Total Installments (count)
- Pending (count + amount)
- Overdue (count + amount - highlighted in red)
- Due Today (count + amount - highlighted in orange)
- Total Outstanding (sum in NAD)

#### Results Table
- **Columns**: 
  1. Invoice # (sortable)
  2. Customer Name (sortable)
  3. Phone (sortable)
  4. Due Date (sortable)
  5. Amount Due (sortable)
  6. Amount Paid
  7. Balance (sortable)
  8. Status (color-coded badge)
  9. Actions (View, Pay, Print)

- **Row Interactions**:
  - Hover: Subtle highlight
  - Click row: Opens detail panel
  - Double-click: Opens payment panel directly
  - Keyboard: Arrow keys navigate, Enter opens

#### Action Panel (Payment Panel)
- Slide-in from right (400px desktop, full-screen mobile)
- Sticky customer header
- Payment form with validation
- Real-time change calculation
- Confirmation dialog for amounts > NAD 5,000

---

## 3. Search Functionality

### 3.1 Multi-Field Search
- Searches across: Invoice Number, Customer Name, Phone, National ID
- Real-time filtering (no submit button needed)
- Debounce: 300ms to reduce database queries
- Minimum 2 characters to trigger search

### 3.2 Advanced Filters
- **Status Filter**: Single or multi-select dropdown
- **Due Date Range**: Date picker with presets
  - Today
  - This Week
  - This Month
  - Custom Range
- **Branch Filter** (Admin only): Multi-select for all branches

### 3.3 Search Result Highlighting
- Matching text highlighted in results
- "No results" state with suggestions

---

## 4. Data Display Specifications

### 4.1 Table Column Details

| Column | Width | Format | Notes |
|--------|-------|--------|-------|
| Invoice # | 100px | Monospace | Sortable, click to copy |
| Customer Name | 180px | Text | Primary sort key |
| Phone | 120px | Text | Click to call (mobile) |
| Due Date | 100px | Date | Color-coded if overdue |
| Amount Due | 100px | Currency | Right-aligned |
| Amount Paid | 100px | Currency | Right-aligned |
| Balance | 100px | Currency | Right-aligned, bold if > 0 |
| Status | 100px | Badge | Color-coded |
| Actions | 100px | Buttons | View, Pay, Print |

### 4.2 Status Color Coding

```
┌─────────────┬────────────────┬────────────────────────────────┐
│   Status    │     Color      │          Meaning               │
├─────────────┼────────────────┼────────────────────────────────┤
│ PENDING     │ Amber/Yellow   │ Payment not yet due             │
│             │ #F59E0B        │ No payments made              │
├─────────────┼────────────────┼────────────────────────────────┤
│ PARTIAL     │ Blue           │ Some payment made              │
│             │ #3B82F6        │ Balance remaining             │
├─────────────┼────────────────┼────────────────────────────────┤
│ PAID        │ Green          │ Fully paid for current period │
│             │ #10B981        │ or completed                   │
├─────────────┼────────────────┼────────────────────────────────┤
│ OVERDUE     │ Red            │ Past due date, no payment      │
│             │ #EF4444        │ Urgent attention              │
└─────────────┴────────────────┴────────────────────────────────┘
```

### 4.3 Status Badge Component
- Pill-shaped with icon + text
- Icon changes based on status
- Hover shows tooltip with details
- Click filters table by that status

---

## 5. Payment Processing

### 5.1 Payment Flow

```mermaid
graph LR
    A[Select Installment] --> B[View Details]
    B --> C[Enter Amount]
    C --> D[Select Method]
    D --> E{Amount > NAD 5000?}
    E -->|Yes| F[Confirm Dialog]
    E -->|No| G[Process Payment]
    F --> G
    G --> H[Update Database]
    H --> I[Show Receipt]
    I --> J[Print Option]
```

### 5.2 Payment Form Fields

| Field | Type | Validation | Quick Actions |
|-------|------|------------|----------------|
| Amount | Number Input | Required, > 0, ≤ Balance | [Full] [Half] [Minimum] |
| Method | Radio/Tabs | Required | Cash, Card, Transfer, Mobile |
| Reference | Text Input | Optional | Auto-generate option |
| Notes | Textarea | Optional, max 200 chars | None |

### 5.3 Quick Amount Buttons
- **Full**: Pay entire remaining balance
- **Half**: Pay 50% of balance
- **Minimum**: Pay the minimum monthly installment amount
- **Custom**: Manual entry

### 5.4 Change Calculation (Cash Payments)
- Display: "Change to return: NAD XXX.XX"
- Auto-calculate based on amount received
- Quick buttons: Exact amount, Round to nearest 10, 100

### 5.5 Receipt Generation
- Auto-generate after successful payment
- Receipt includes:
  - Company name & branch
  - Invoice number
  - Customer name & phone
  - Payment amount & method
  - Running balance
  - Date & time
  - Cashier name
- Print options: Standard, Thermal (58mm)

---

## 6. Information Hierarchy

### 6.1 Visual Priority Levels

```
LEVEL 1 - Critical (Largest, Bold)
├── Balance Due (Red when overdue)
├── Amount to Pay
└── Payment Confirmation

LEVEL 2 - Important (Medium, Colored)
├── Customer Name
├── Due Date (if overdue = red)
├── Status Badge
└── Action Buttons

LEVEL 3 - Supporting (Normal)
├── Invoice Number
├── Phone Number
├── Payment History Link
└── Branch Name

LEVEL 4 - Context (Small, Gray)
├── Last Payment Date
├── Total Installments
└── Store Location
```

### 6.2 Collapsible Sections
- Payment History: Collapsed by default, expand to see all payments
- Customer Details: Collapsed by default
- Installment Schedule: Accordion per installment month

---

## 7. User Experience Features

### 7.1 Keyboard Shortcuts

| Shortcut | Action | Context |
|----------|--------|---------|
| `/` | Focus search input | Anywhere |
| `Esc` | Close modal/panel | When open |
| `Enter` | Open selected installment | When row focused |
| `P` | Open payment form | When installment selected |
| `Ctrl+P` | Process payment | When form complete |
| `←` / `→` | Navigate rows | Table focused |
| `↑` / `↓` | Move between rows | Table focused |
| `T` | Toggle status filter | Anywhere |
| `O` | Filter overdue only | Anywhere |
| `L` | Clear all filters | Anywhere |
| `F2` | Quick search focus | Anywhere |
| `Print` | Print receipt | After payment |

### 7.2 Auto-Focus Behavior
- Search input: Auto-focused on page load
- Amount field: Focused when payment form opens
- Confirmation button: Default when amount > threshold

### 7.3 Error Messages
- Inline validation with red border + message below field
- Toast notifications for system errors
- Clear action to retry failed operations

### 7.4 Confirmation Dialogs
- Amount > NAD 5,000: Require typing customer name to confirm
- Multiple overdue: Show summary before bulk actions
- Cancel with unsaved: Prompt to save or discard

### 7.5 Success Feedback
- Green toast: "Payment recorded successfully"
- Auto-print prompt: "Would you like to print receipt?"
- Auto-close panel after 3 seconds (configurable)

---

## 8. Mobile/Touch Considerations

### 8.1 Responsive Breakpoints

| Breakpoint | Width | Layout Changes |
|------------|-------|----------------|
| Mobile | < 640px | Single column, stacked filters, full-screen panels |
| Tablet | 640-1024px | 2-column results, collapsible sidebar |
| Desktop | > 1024px | Full layout with side panel |

### 8.2 Touch Optimizations
- Minimum touch target: 44x44px
- Swipe gestures: Swipe right to mark as paid (optional)
- Pull-to-refresh on mobile
- Large buttons for primary actions
- No hover-dependent interactions

### 8.3 Mobile-Specific Features
- Phone number: Tap to call
- Address: Tap to open maps
- QR code scan for invoice lookup (future)

---

## 9. Speed Optimizations

### 9.1 Data Loading Strategy

```
┌─────────────────────────────────────────────────────────────┐
│                    INITIAL LOAD                              │
│  ├── Fetch: Current page (25 records)                      │
│  ├── Fetch: Counts by status (cached)                       │
│  └── Fetch: Outstanding total (cached)                      │
├─────────────────────────────────────────────────────────────┤
│                    BACKGROUND                                │
│  ├── Cache: Customer names (localStorage)                   │
│  ├── Prefetch: Next page on hover/focus                    │
│  └── IndexDB: Store recent searches                         │
├─────────────────────────────────────────────────────────────┤
│                    ON DEMAND                                 │
│  ├── Payment history: Fetch on modal open                   │
│  ├── Full details: Fetch on row click                      │
│  └── Customer details: Fetch on expand                      │
└─────────────────────────────────────────────────────────────┘
```

### 9.2 Performance Targets

| Metric | Target | Measurement |
|--------|--------|-------------|
| Initial Load | < 2s | First contentful paint |
| Search Response | < 500ms | Debounce + DB query |
| Page Navigation | < 300ms | Table render |
| Payment Submit | < 1s | Database update + response |
| Print Generation | < 2s | Receipt render |

### 9.3 Caching Strategy
- **Redis-style caching** (in-memory for session):
  - Status counts: Cache for 5 minutes
  - Customer list: Cache for 10 minutes
  - Branch info: Cache for session
- **Optimistic Updates**: UI updates before server confirms

### 9.4 Virtual Scrolling
- For tables > 100 records
- Render only visible rows + 5 buffer
- Maintain scroll position on filter change

---

## 10. Component Specifications

### 10.1 Search Input Component
```
Props:
- placeholder: string
- value: string
- onChange: (value: string) => void
- onClear: () => void
- debounceMs: number (default: 300)
- autoFocus: boolean

States:
- Default: Gray border, placeholder visible
- Focused: Primary color ring, cursor blinking
- Has Value: Show X clear button
- Loading: Show spinner icon
```

### 10.2 Status Badge Component
```
Props:
- status: 'pending' | 'partial' | 'paid' | 'overdue'
- showIcon: boolean (default: true)
- size: 'sm' | 'md' | 'lg' (default: md)

Colors (Tailwind):
- pending: bg-amber-100 text-amber-700
- partial: bg-blue-100 text-blue-700
- paid: bg-emerald-100 text-emerald-700
- overdue: bg-red-100 text-red-700
```

### 10.3 Payment Form Component
```
Props:
- installment: InstallmentRecord
- onSubmit: (payment: PaymentData) => Promise<void>
- onCancel: () => void

Fields:
- amount: Required, 0.01 - remaining balance
- method: Required, enum [cash, card, transfer, mobile]
- reference: Optional, max 50 chars
- notes: Optional, max 200 chars

Validation:
- Real-time validation on blur
- Submit button disabled until valid
- Show inline errors below fields
```

### 10.4 Stats Card Component
```
Props:
- label: string
- value: string | number
- trend?: 'up' | 'down' | 'neutral'
- highlight?: boolean
- onClick?: () => void

Variants:
- Default: White bg, gray text
- Highlight: Colored bg (for alerts)
- Clickable: Cursor pointer, hover effect
```

---

## 11. User Flow: Search to Payment

### 11.1 Happy Path Flow

```
1. PAGE LOAD
   └─> Auto-focus search input
   └─> Show today's overdue items (default view)

2. SEARCH (Typing "john")
   └─> Debounce 300ms
   └─> Query: LIKE '%john%' on name, phone, invoice
   └─> Highlight matching text in results

3. SELECT RECORD
   └─> Click row OR press Enter when focused
   └─> Open Action Panel (slide from right)
   └─> Show customer & payment details

4. ENTER PAYMENT
   └─> Click "Full" for balance OR enter custom
   └─> Select payment method
   └─> Enter reference (optional)

5. CONFIRM
   └─> Click "Process Payment"
   └─> If > NAD 5000: Show confirmation dialog
   └─> Process in database
   └─> Show success toast

6. RECEIPT
   └─> Auto-generate receipt
   └─> Show print dialog
   └─> Close panel, refresh table
```

### 11.2 Alternative Flows

**Quick Pay (Keyboard)**
1. Press `/` → Search focused
2. Type invoice # → Results filter
3. Press `↓` to navigate → Row selected
4. Press `P` → Payment panel opens
5. Press `Enter` → Full amount, process
6. Done!

**Overdue Processing**
1. Click "Overdue" filter pill
2. View list of overdue items
3. Click item → Payment panel
4. Process payment
5. Next item auto-selected

---

## 12. Accessibility (WCAG 2.1 AA)

### 12.1 Requirements
- All interactive elements keyboard accessible
- Color contrast ratio ≥ 4.5:1 for text
- Focus indicators visible (outline: 2px solid primary)
- Screen reader labels for all icons
- Error messages announced to screen readers

### 12.2 ARIA Implementation
```html
<!-- Search -->
<input 
  aria-label="Search installments"
  aria-describedby="search-help"
  role="searchbox"
/>

<!-- Status Badge -->
<span 
  role="status" 
  aria-label="Payment status: Overdue"
>
  <Icon /> Overdue
</span>

<!-- Table -->
<table role="grid" aria-label="Installment payments">
  <thead role="rowgroup">
    <tr role="row">
      <th role="columnheader" aria-sort="ascending">Invoice</th>
```

---

## 13. Implementation Notes

### 13.1 Existing Code to Reference
- [`Installments.tsx`](erp-system/src/pages/Installments.tsx): Current implementation
- [`Sales.tsx`](erp-system/src/pages/Sales.tsx): POS patterns, receipt printing
- [`Customers.tsx`](erp-system/src/pages/Customers.tsx): Customer search/filter patterns

### 13.2 Database Considerations
- Use existing `installments` table
- Use existing `installment_payments` table
- Consider adding `last_viewed_at` for recent items
- Index on: `customer_id`, `status`, `next_due_date`

### 13.3 Future Enhancements
- QR code scanning for quick lookup
- Offline mode with sync
- Push notifications for due payments
- Bulk payment processing
- Payment reminders (SMS/WhatsApp)
