# Fix Sales Issues - Complete Guide

## Issues Fixed

### 1. Database Schema Error: "column 'cash_invoice_prefix' does not exist"

**Problem**: The `process_sale_with_accounting` function was trying to select columns from the `stores` table that didn't exist:
- `cash_invoice_prefix`
- `laybuy_invoice_prefix`
- `cash_daily_counter`
- `laybuy_counter`
- `last_cash_date`

**Solution**: Created SQL script to add these columns to the `stores` table with proper defaults.

### 2. Bulk Pricing Not Working

**Problem**: When updating quantity in cart, the bulk pricing logic wasn't using the correct base price calculation. It was using `store_price` directly instead of considering:
- Sale price (when product is on sale)
- Field price (for field stores)
- Store price (for regular stores)

**Solution**: Updated the `updateQty` function in `Sales.tsx` to use the same pricing logic as `addToCart`:
1. First calculate the base price considering sale status and store type
2. Then check if bulk pricing should apply (takes precedence over sale price for bulk orders)

## How to Apply Fixes

### Step 1: Run SQL Script in Supabase

1. Go to your Supabase Dashboard
2. Navigate to SQL Editor
3. Copy and paste the contents of `fix-all-sales-issues.sql`
4. Click "Run" to execute

This will:
- Add missing columns to `stores` table
- Verify `bulk_price` and `min_qty_for_discount` columns exist in `products` table
- Update the `process_sale_with_accounting` function to handle missing columns gracefully

### Step 2: Frontend Changes (Already Applied)

The following changes have been made to `Sales.tsx`:

#### Updated `updateQty` Function

The function now correctly calculates the base price before applying bulk discounts:

```typescript
const updateQty = (productId: string, qty: number) => {
  if (qty < 1) { setCart(cart.filter(c => c.product.id !== productId)); return; }
  const item = cart.find(c => c.product.id === productId);
  if (item) {
    const stockQty = item.product.stock_quantity || 0;
    if (stockQty > 0 && qty > stockQty) return;
    
    // Recalculate price based on new quantity for bulk discount
    const minQtyForDiscount = item.product.min_qty_for_discount || 1;
    
    // Calculate base price (same logic as addToCart)
    let basePrice = 0;
    if (item.product.is_on_sale && item.product.sale_price && item.product.sale_price > 0) {
      // Product is on sale - use sale price
      basePrice = item.product.sale_price;
    } else if (selectedStore?.store_category === 'field') {
      // Field store - use field price
      basePrice = item.product.field_price || item.product.store_price || item.product.sale_price || 0;
    } else {
      // Regular store - use store price
      basePrice = item.product.store_price || item.product.sale_price || 0;
    }
    
    let newUnitPrice = basePrice;
    let newIsBulkPrice = false;
    
    // Check if bulk pricing should apply (takes precedence over sale price for bulk orders)
    if (qty >= minQtyForDiscount && item.product.bulk_price && item.product.bulk_price > 0) {
      newUnitPrice = item.product.bulk_price;
      newIsBulkPrice = true;
    }
    
    setCart(cart.map(c => c.product.id === productId ? {
      ...c, qty, unitPrice: newUnitPrice, totalPrice: qty * newUnitPrice, isBulkPrice: newIsBulkPrice
    } : c));
  }
};
```

## How Bulk Pricing Works

### Setting Up Bulk Pricing for Products

1. Go to **Products** page
2. Click **Add Product** or **Edit** an existing product
3. In the form, you'll see:
   - **Bulk Price**: The discounted price per unit when buying in bulk
   - **Bulk Quantity**: Minimum quantity required to get bulk pricing (default is 1)

### Example

- **Product**: Widget
- **Store Price**: $10.00
- **Bulk Price**: $8.00
- **Bulk Quantity**: 5

**Scenarios**:
- Buying 1-4 units: Uses store price ($10.00 each)
- Buying 5+ units: Uses bulk price ($8.00 each)

### Visual Indicator

When bulk pricing is applied in the cart, you'll see:
- "(Bulk Price)" label next to the unit price
- The unit price will be the bulk price instead of the regular price

## Pricing Priority

The system uses the following priority for pricing:

1. **Bulk Price** (if quantity >= min_qty_for_discount and bulk_price > 0)
2. **Sale Price** (if product is on sale and sale_price > 0)
3. **Field Price** (if store category is 'field')
4. **Store Price** (default for regular stores)

## Testing the Fixes

### Test 1: Create a Sale

1. Go to **Sales** page
2. Click **New Invoice**
3. Select **Cash Sale** or **Installment**
4. Add products to cart
5. Complete the sale
6. Verify no errors appear

### Test 2: Bulk Pricing

1. Go to **Products** page
2. Edit a product and set:
   - Store Price: $10.00
   - Bulk Price: $8.00
   - Bulk Quantity: 5
3. Go to **Sales** page
4. Add the product to cart with quantity 1
   - Should show $10.00 each
5. Update quantity to 5
   - Should show $8.00 each with "(Bulk Price)" label
6. Update quantity back to 4
   - Should show $10.00 each again

### Test 3: Bulk Pricing with Sale Price

1. Edit a product and set:
   - Store Price: $10.00
   - Sale Price: $9.00 (with "On Sale" enabled)
   - Bulk Price: $7.00
   - Bulk Quantity: 5
2. Add to cart with quantity 1
   - Should show $9.00 each (sale price)
3. Update quantity to 5
   - Should show $7.00 each (bulk price takes precedence)

## Troubleshooting

### Issue: Bulk pricing still not working

**Check**:
1. Verify `bulk_price` and `min_qty_for_discount` columns exist in `products` table
2. Check that the product has:
   - `bulk_price` > 0
   - `min_qty_for_discount` set to a value >= 1
3. Ensure quantity in cart meets or exceeds `min_qty_for_discount`

### Issue: "column does not exist" error persists

**Solution**:
1. Run the `fix-all-sales-issues.sql` script again
2. Check the output for any error messages
3. Verify columns were added by running:
   ```sql
   SELECT column_name FROM information_schema.columns 
   WHERE table_name = 'stores' 
   AND column_name IN ('cash_invoice_prefix', 'laybuy_invoice_prefix', 'cash_daily_counter', 'laybuy_counter', 'last_cash_date');
   ```

### Issue: Sale creation fails with other errors

**Check**:
1. Verify `chart_of_accounts` table has required account codes:
   - 1102 (Cash Account)
   - 4101 (Sales Revenue)
   - 1101 (Accounts Receivable)
   - 4450 (Cash Surplus)
   - 1201 (Inventory)
   - 5101 (Cost of Goods Sold)

2. If accounts don't exist, the function will skip journal entry creation and continue with sale creation

## Files Modified

- `erp-system/src/pages/Sales.tsx` - Updated `updateQty` function
- `erp-system/fix-all-sales-issues.sql` - Database schema fixes
- `erp-system/fix-stores-invoice-columns.sql` - Stores table fixes
- `erp-system/fix-process-sale-accounting.sql` - Function update

## Summary

All issues have been fixed:
1. ✅ Database schema errors resolved by adding missing columns
2. ✅ Bulk pricing logic fixed to use correct base price calculation
3. ✅ Visual indicator for bulk pricing already exists in cart
4. ✅ Ability to set bulk pricing for products already exists in Products page

The system should now work correctly for creating sales and applying bulk pricing based on quantity.
