# Migration Guide: Supabase-Direct to Offline-First Architecture

## Overview

This guide explains how to migrate existing pages from direct Supabase calls to the new offline-first architecture.

## Architecture

```
Before: Page Component -> supabase.from('table').select(...)
After:  Page Component -> Repository -> Local Dexie DB -> Sync Engine -> Supabase
```

## New Files Structure

```
src/db/
  types.ts          # All TypeScript interfaces
  schema.ts         # Dexie schema definitions
  database.ts       # Dexie Database class
  index.ts          # Public exports
  provider.tsx      # React context provider + hooks
  sync/
    index.ts        # Sync engine orchestrator
    types.ts        # Sync config/types
    metadata.ts     # Entity metadata helpers
    uploader.ts     # Upload to Supabase
    downloader.ts   # Download from Supabase
    conflictResolver.ts  # Conflict resolution
    queue.ts        # Offline sync queue
  cloudinary/
    index.ts        # Cloudinary offline service
    types.ts        # Cloudinary types
  repositories/
    BaseRepository.ts         # Base CRUD operations
    SaleRepository.ts         # Sales operations
    ProductRepository.ts      # Product + stock operations
    StockRepository.ts        # Full stock management
    CustomerRepository.ts     # Customer operations
    InstallmentRepository.ts  # Installment operations
    EmployeeRepository.ts     # HR operations
    SyncStatusRepository.ts   # Sync monitoring
  services/
    invoiceNumber.ts  # Offline invoice numbering
```

## Available Repositories

| Repository | Table(s) | Key Methods |
|-----------|----------|-------------|
| `saleRepository` | sales, sale_items | processCompleteSale, findByInvoiceNumber, getTodaySales |
| `productRepository` | products, product_stock | findByBarcode, deductStock, addStock, transferStock |
| `stockRepository` | product_stock, stock_transactions | createTransfer, completeTransfer, createAdjustment, bulkReceive |
| `customerRepository` | customers | search, getWithOutstandingBalance |
| `installmentRepository` | installments, installment_payments | recordPayment, recordDownPayment, findOverdue |
| `employeeRepository` | employees + HR tables | recordAttendance, createPayroll, createCommissionCalculation |
| `syncStatusRepository` | syncQueue, syncLog | getPendingCount, getOverallHealth |

## React Hooks

```tsx
import { useDatabase, useLiveQuery } from '../db';

// In component:
const { isOnline, syncStatus, forceSync } = useDatabase();

// Live query that re-fetches when deps change:
const { data: products, loading } = useLiveQuery(
  () => productRepository.findActive(),
  []
);
```

## Migration Steps Per Page

### Step 1: Replace Imports
```tsx
// Before:
import { supabase } from '../supabaseClient';

// After:
import { productRepository, useLiveQuery, useDatabase } from '../db';
```

### Step 2: Replace Data Fetching
```tsx
// Before:
const [products, setProducts] = useState([]);
useEffect(() => {
  const { data } = await supabase.from('products').select('*');
  setProducts(data);
}, []);

// After:
const { data: products, loading } = useLiveQuery(
  () => productRepository.findActive(),
  []
);
```

### Step 3: Replace Mutations
```tsx
// Before:
await supabase.from('products').insert(newProduct);

// After:
await productRepository.create(newProduct);
```

### Step 4: Replace Transactions
```tsx
// Before:
await supabase.rpc('process_sale_with_accounting', { ... });

// After:
const sale = await saleRepository.processCompleteSale({
  saleType: 'cash',
  totalAmount: 100,
  items: [...],
  invoiceNumber: await getNextInvoiceNumber(storePrefix),
  // ...
});
```

## Critical Operations

### Sales (with stock deduction)
```tsx
import { saleRepository } from '../db';
import { productRepository } from '../db';
import { getNextInvoiceNumber } from '../db/services/invoiceNumber';

// Create invoice
const invoiceNum = await getNextInvoiceNumber(storePrefix, saleType);
const result = await saleRepository.processCompleteSale({
  saleType, totalAmount, items, invoiceNumber: invoiceNum, ...
});

// If RPC process_sale_with_accounting is needed:
// 1. Create sale locally first
// 2. Sync engine will call Supabase RPC
// 3. Or call the RPC directly if online
```

### Installment Payment
```tsx
import { installmentRepository } from '../db';

await installmentRepository.recordPayment({
  installmentId, amount, paymentMethod, saleId, ...
});
```

### Stock Receiving
```tsx
import { stockRepository } from '../db';

await stockRepository.bulkReceive({
  storeId, items, supplierName, ...
});
```

## Sync Engine Notes

- The sync engine runs automatically every 30 seconds
- It uploads pending local changes to Supabase
- It downloads remote changes from Supabase
- Conflicts are logged and can be reviewed
- Financial data conflicts require manual resolution
- Inventory data uses merge strategy

## Testing Offline Behavior

1. Open DevTools -> Network tab
2. Check "Offline" checkbox
3. Create sales, products, customers
4. Verify they appear in local database
5. Uncheck "Offline"
6. Verify sync happens automatically
7. Check SyncStatus component for pending count

## Error Monitoring

```tsx
import { syncStatusRepository } from '../db';

const health = await syncStatusRepository.getOverallHealth();
console.log({
  pendingSync: health.pendingSync,
  failedSyncs: health.failedSyncs,
  conflicts: health.conflicts,
});
```
