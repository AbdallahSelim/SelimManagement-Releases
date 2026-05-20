import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { syncQueue } from '../db/sync/queue';
import {
  Search, Plus, Minus, Trash2, Loader2, ArrowLeft, Receipt,
  CheckCircle, X, Eye, Package, ArrowUpRight, RotateCcw, Store, Printer, FileText, Download, AlertCircle
} from 'lucide-react';

interface Product {
  id: string;
  name: string;
  barcode: string;
  category: string;
  stock_quantity: number;
}

interface Store {
  id: string;
  name_en: string;
  store_category: string;
}

interface SaleItem {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

interface Sale {
  id: string;
  invoice_number: string;
  created_at: string;
  customer_name: string;
  sale_type: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  down_payment: number;
  status: string;
  returned: boolean;
  store_id: string;
  store_name?: string;
  items?: SaleItem[];
}

interface ReturnItem {
  sale_item_id: string;
  product_id: string;
  product_name: string;
  original_qty: number;
  return_qty: number;
  unit_price: number;
  subtotal: number;
}

type ViewMode = 'list' | 'select-sale' | 'process-return' | 'success' | 'print';

// For print functionality
interface PrintableReturn {
  return_id: string;
  created_at: string;
  invoice_number: string;
  customer_name: string;
  total_amount: number;
  reason: string;
  items: { product_name: string; quantity: number; unit_price: number; subtotal: number }[];
  store_name: string;
}

export default function SalesReturns() {
  const { userProfile } = useAuth();
  const [view, setView] = useState<ViewMode>('list');
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStore, setSelectedStore] = useState<string>('');
  
  // Selected sale for return
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [returnReason, setReturnReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  
  // Return history
  const [returns, setReturns] = useState<any[]>([]);
  const [loadingReturns, setLoadingReturns] = useState(false);
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [notificationCount, setNotificationCount] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState<any[]>([]);
  const [loadingApprovals, setLoadingApprovals] = useState(false);

  // Print view
  const [printReturn, setPrintReturn] = useState<PrintableReturn | null>(null);
  const [companySettings, setCompanySettings] = useState<any>(null);
  const [printFormat, setPrintFormat] = useState<'normal' | 'thermal'>('normal');

  // Fetch company settings for printing
  const fetchCompanySettings = async () => {
    try {
      const data = await db.company_settings.limit(1).first();
      if (data) {
        setCompanySettings(data);
        setPrintFormat((data as any).default_print_format || 'normal');
      }
    } catch (err) { console.error('Error fetching company settings:', err); }
  };

  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  // Fetch stores
  const fetchStores = async () => {
    try {
      const data = await db.stores
        .filter(item => item.is_active === true)
        .toArray();
      if (data) setStores(data as any);
    } catch (err) { console.error('Error fetching stores:', err); }
  };

  // Fetch products for display
  const fetchProducts = async () => {
    try {
      const data = await db.products
        .filter(item => item.is_active === true)
        .toArray();
      if (data) setProducts(data as any);
    } catch (err) { console.error('Error fetching products:', err); }
  };

  // Fetch completed sales that can be returned
  const fetchSales = async () => {
    try {
      setLoading(true);

      // Non-admin must have a store_id — no data otherwise
      if (!isAdmin && !userProfile?.store_id) {
        setSales([]);
        return;
      }

      let results = await db.sales
        .where('status').equals('completed')
        .filter(s => !s.deleted_at)
        .toArray();

      results = results.filter(s => s.total_amount > 0);

      if (userProfile?.store_id && !isAdmin) {
        results = results.filter(s => s.store_id === userProfile.store_id);
      } else if (selectedStore) {
        results = results.filter(s => s.store_id === selectedStore);
      }

      results.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      results = results.slice(0, 100);

      const transformed: Sale[] = (results || []).map((s: any) => ({
        id: s.id,
        invoice_number: s.invoice_number || s.id?.slice(0, 8).toUpperCase(),
        created_at: s.created_at,
        customer_name: s.customer_name || 'Cash Customer',
        sale_type: s.sale_type,
        total_amount: s.total_amount,
        paid_amount: s.paid_amount,
        remaining_amount: s.remaining_amount,
        down_payment: s.down_payment || 0,
        status: s.status,
        returned: s.returned || false,
        store_id: s.store_id,
      }));
      setSales(transformed);
    } catch (err) {
      console.error('Error fetching sales:', err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch sale items for a specific sale
  const fetchSaleItems = async (saleId: string) => {
    try {
      const data = await db.sale_items
        .where('sale_id').equals(saleId)
        .filter(s => !s.deleted_at)
        .toArray();
      return data || [];
    } catch (err) {
      console.error('Error fetching sale items:', err);
      return [];
    }
  };

  // Fetch returns history
  const fetchReturns = async () => {
    setLoadingReturns(true);
    try {
      // Non-admin must have a store_id — no data otherwise
      if (!isAdmin && !userProfile?.store_id) {
        setReturns([]);
        setLoadingReturns(false);
        return;
      }

      let results: any[] = await db.sales_returns
        .filter(r => !r.deleted_at)
        .toArray();

      if (isAdmin && selectedStore) {
        results = results.filter(r => r.store_id === selectedStore);
      } else if (userProfile?.store_id && !isAdmin) {
        results = results.filter(r => r.store_id === userProfile.store_id);
      }

      results.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      results = results.slice(0, 50);

      const enriched = await Promise.all(results.map(async (ret: any) => {
        const sale = ret.sale_id ? await db.sales.where('id').equals(ret.sale_id).first() : null;
        const items = await db.return_items
          .where('return_id').equals(ret.id)
          .filter(i => !i.deleted_at)
          .toArray();
        return {
          ...ret,
          sales: sale ? { invoice_number: sale.invoice_number, customer_name: sale.customer_name, store_id: sale.store_id } : null,
          items: items.map(i => ({
            product_name: i.product_name,
            quantity: i.return_qty,
            unit_price: i.unit_price,
            subtotal: i.subtotal,
          })),
        };
      }));

      setReturns(enriched);
    } catch (err) {
      console.error('Error fetching returns:', err);
    } finally {
      setLoadingReturns(false);
    }
  };

  // Print return from list
  const printReturnFromList = async (ret: any) => {
    try {
      const sale = ret.sales;
      const storeName = stores.find(s => s.id === ret.store_id)?.name_en || 'Store';
      
      setPrintReturn({
        return_id: ret.id,
        created_at: ret.created_at,
        invoice_number: sale?.invoice_number || '',
        customer_name: sale?.customer_name || '',
        total_amount: ret.total_amount,
        reason: ret.reason,
        items: ret.items || [],
        store_name: storeName,
      });
      
      // Fetch company settings and show print view
      await fetchCompanySettings();
      setView('print');
    } catch (err) { console.error('Error loading return for print:', err); }
  };

  // Download return as PDF
  const downloadReturnPDF = async (ret: any) => {
    try {
      const settings = await db.company_settings.limit(1).first();

      const companyName = settings?.company_name || 'Selim ERP';
      const companyAddress = settings?.company_address || '';
      const companyPhone = settings?.company_phone || '';
      const companyTaxNumber = settings?.company_tax_number || '';
      const receiptFooter = settings?.receipt_footer || 'Thank you!';
      const storeName = stores.find(s => s.id === ret.store_id)?.name_en || 'Store';
      const returnId = ret.id.slice(0, 8).toUpperCase();
      const invoiceNumber = ret.sales?.invoice_number || '';
      const customerName = ret.sales?.customer_name || '';

      const itemsHtml = (ret.items || []).map((item: any, i: number) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${i + 1}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${item.product_name}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.unit_price).toFixed(2)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.subtotal).toFixed(2)}</td>
        </tr>
      `).join('');

      const downloadHtml = `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="utf-8"><title>Return ${returnId}</title>
<style>
  @media print { @page { margin: 10mm; } body { -webkit-print-color-adjust: exact; } }
  body { font-family: 'Segoe UI', Arial, sans-serif; margin:0; padding:20px; color:#1f2937; }
  .invoice-box { max-width:800px; margin:0 auto; background:#fff; }
  .header { text-align:center; border-bottom:2px solid #dc2626; padding-bottom:15px; margin-bottom:20px; }
  .header h1 { margin:0; color:#dc2626; font-size:24px; }
  .header .subtitle { color:#dc2626; font-size:14px; font-weight:600; margin-top:4px; }
  .header p { margin:4px 0; color:#6b7280; font-size:13px; }
  .info-row { display:flex; justify-content:space-between; margin-bottom:20px; }
  .info-box { width:48%; }
  .info-box p { margin:3px 0; font-size:13px; }
  .info-box .label { color:#6b7280; }
  .info-box .value { font-weight:600; color:#1f2937; }
  table { width:100%; border-collapse:collapse; margin-bottom:20px; }
  th { background:#dc2626; color:#fff; padding:10px 8px; font-size:13px; text-align:left; }
  th:first-child { text-align:center; width:40px; }
  th:nth-child(3) { text-align:center; width:60px; }
  th:nth-child(4) { text-align:right; width:100px; }
  th:nth-child(5) { text-align:right; width:120px; }
  .totals { text-align:right; margin-top:10px; }
  .totals p { margin:4px 0; font-size:14px; }
  .totals .grand { font-size:18px; font-weight:700; color:#dc2626; }
  .footer { text-align:center; margin-top:30px; padding-top:15px; border-top:1px solid #e5e7eb; color:#6b7280; font-size:12px; }
  .no-print { text-align:center; margin-bottom:15px; }
  .no-print button { background:#dc2626; color:#fff; border:none; padding:10px 24px; border-radius:8px; font-size:14px; cursor:pointer; }
  .no-print button:hover { background:#b91c1c; }
  @media print { .no-print { display:none; } }
  .reason { background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:12px; margin-bottom:20px; }
  .reason p { margin:0; font-size:13px; }
  .reason .label { color:#dc2626; font-weight:600; }
</style></head>
<body>
  <div class="no-print">
    <button onclick="window.print()">Save as PDF / Print</button>
    <p style="color:#6b7280;font-size:12px;margin-top:6px;">Click the button above, then select "Save as PDF" in the print dialog.</p>
  </div>
  <div class="invoice-box">
    <div class="header">
      <h1>${companyName}</h1>
      <p class="subtitle">RETURN INVOICE</p>
      ${companyAddress ? `<p>${companyAddress}</p>` : ''}
      ${companyPhone ? `<p>Phone: ${companyPhone}</p>` : ''}
      ${companyTaxNumber ? `<p>Tax: ${companyTaxNumber}</p>` : ''}
    </div>
    <div class="info-row">
      <div class="info-box">
        <p class="label">Return #</p>
        <p class="value">${returnId}</p>
        <p class="label" style="margin-top:8px;">Original Invoice</p>
        <p class="value">${invoiceNumber}</p>
        <p class="label" style="margin-top:8px;">Date</p>
        <p class="value">${new Date(ret.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </div>
      <div class="info-box" style="text-align:right;">
        <p class="label">Customer</p>
        <p class="value">${customerName}</p>
        <p class="label" style="margin-top:8px;">Store</p>
        <p class="value">${storeName}</p>
      </div>
    </div>
    ${ret.reason ? `<div class="reason"><p><span class="label">Reason:</span> ${ret.reason}</p></div>` : ''}
    <table>
      <thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
      <tbody>${itemsHtml || '<tr><td colspan="5" style="text-align:center;padding:20px;color:#9ca3af;">No items</td></tr>'}</tbody>
    </table>
    <div class="totals">
      <p class="grand">Total Refund: <strong>NAD ${Number(ret.total_amount).toFixed(2)}</strong></p>
    </div>
    <div class="footer"><p>${receiptFooter}</p></div>
  </div>
</body>
</html>`;

      const blob = new Blob([downloadHtml], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Return-${returnId}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error downloading return:', err);
    }
  };

  const fetchNotificationCount = async () => {
    try {
      const count = await db.table('purchase_notifications')
        .where('notification_type').equals('return_approval')
        .filter((n: any) => !n.is_read && !n.deleted_at)
        .count();
      setNotificationCount(count);
    } catch { /* silent */ }
  };

  useEffect(() => {
    fetchStores();
    fetchProducts();
    fetchSales();
    fetchReturns();
    fetchPendingApprovals();
    fetchNotificationCount();
  }, [selectedStore, userProfile?.store_id]);

  // Fetch company settings when entering print view
  useEffect(() => {
    if (view === 'print') {
      fetchCompanySettings();
    }
  }, [view]);

  // Filter sales
  const filteredSales = sales.filter(sale => {
    if (!searchTerm) return true;
    const search = searchTerm.toLowerCase();
    return (
      sale.invoice_number?.toLowerCase().includes(search) ||
      sale.customer_name?.toLowerCase().includes(search)
    );
  });

  // Filter returns
  const filteredReturns = returns.filter(ret => {
    const search = searchTerm.toLowerCase();
    if (searchTerm) {
      const invNum = (ret.invoice_number || (ret.sales?.invoice_number) || '');
      const custName = (ret.customer_name || (ret.sales?.customer_name) || '');
      if (!invNum.toLowerCase().includes(search) &&
          !custName.toLowerCase().includes(search) &&
          !(ret.reason || '').toLowerCase().includes(search) &&
          !(ret.id || '').toLowerCase().includes(search)) return false;
    }
    if (statusFilter && ret.status !== statusFilter) return false;
    const retDate = new Date(ret.created_at);
    if (filterDateFrom && retDate < new Date(filterDateFrom + 'T00:00:00')) return false;
    if (filterDateTo) {
      const toEnd = new Date(filterDateTo + 'T23:59:59');
      if (retDate > toEnd) return false;
    }
    return true;
  });

  // Select a sale to process return
  const selectSale = async (sale: Sale) => {
    const userStoreId = userProfile?.store_id;
    if (!isAdmin && userStoreId && sale.store_id && sale.store_id !== userStoreId) {
      setError('You can only process returns for sales from your own store.');
      return;
    }
    setSelectedSale(sale);
    const items = await fetchSaleItems(sale.id);

    // Fetch previous returns to calculate remaining quantities
    const prevReturnRecords = await db.sales_returns
      .where('sale_id').equals(sale.id)
      .filter(r => !r.deleted_at)
      .toArray();

    const prevReturnIds = prevReturnRecords.map(r => r.id);
    let prevReturnItems: any[] = [];
    if (prevReturnIds.length > 0) {
      prevReturnItems = await db.return_items
        .where('return_id')
        .anyOf(prevReturnIds)
        .filter(i => !i.deleted_at)
        .toArray();
    }

    // Calculate how many of each product have already been returned
    const returnedQtyMap: Record<string, number> = {};
    prevReturnItems.forEach((ri: any) => {
      returnedQtyMap[ri.product_id] = (returnedQtyMap[ri.product_id] || 0) + (ri.return_qty || 0);
    });

    // Initialize return items with remaining quantities
    const returnItems: ReturnItem[] = items.map((item: any) => {
      const alreadyReturned = returnedQtyMap[item.product_id] || 0;
      const remainingQty = Math.max(0, item.quantity - alreadyReturned);
      return {
        sale_item_id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        original_qty: remainingQty, // Only show what's still available for return
        return_qty: 0,
        unit_price: item.unit_price,
        subtotal: 0,
      };
    });
    
    setReturnItems(returnItems);
    setView('process-return');
  };

  // Update return quantity for an item
  const updateReturnQty = (productId: string, qty: number) => {
    setReturnItems(items => items.map(item => {
      if (item.product_id === productId) {
        const newQty = Math.min(Math.max(0, qty), item.original_qty);
        return {
          ...item,
          return_qty: newQty,
          subtotal: newQty * item.unit_price,
        };
      }
      return item;
    }));
  };

  // Calculate totals
  const totalReturn = returnItems.reduce((sum, item) => sum + item.subtotal, 0);
  const hasReturnItems = returnItems.some(item => item.return_qty > 0);

  // Create notification for admin approval
  const createApprovalNotification = async (returnId: string, amount: number) => {
    try {
      const notifId = crypto.randomUUID();
      await db.table('purchase_notifications').add({
        id: notifId,
        notification_type: 'return_approval',
        title: 'Return Approval Needed',
        message: `A return of NAD ${amount.toFixed(2)} requires your approval.`,
        reference_id: returnId,
        reference_type: 'return',
        recipient_store_id: '',
        recipient_user_id: '',
        is_read: false,
        read_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        deleted_at: null,
        sync_status: 'pending_create',
        device_id: '',
        branch_id: null,
        version: 1,
        last_synced_at: null,
      } as any);
      await syncQueue.enqueue('purchase_notifications', 'INSERT', notifId, { notification_type: 'return_approval', reference_id: returnId, reference_type: 'return' });
    } catch (err) { console.error('Error creating notification:', err); }
  };

  // Process the return
  const processReturn = async () => {
    if (!selectedSale || !hasReturnItems) {
      setError('Please select at least one item to return');
      return;
    }

    setProcessing(true);
    setError(null);

    try {
      const storeId = selectedSale.store_id || userProfile?.store_id || null;
      
      const itemsToReturn = returnItems
        .filter(item => item.return_qty > 0)
        .map(item => ({
          sale_item_id: item.sale_item_id,
          product_id: item.product_id,
          product_name: item.product_name,
          quantity: item.return_qty,
          unit_price: item.unit_price,
          subtotal: item.subtotal,
        }));

      const returnId = crypto.randomUUID();
      const now = new Date().toISOString();
      const isAutoApproved = isAdmin;
      
      const returnRecord = {
        id: returnId,
        sale_id: selectedSale.id,
        invoice_number: selectedSale.invoice_number || '',
        customer_name: selectedSale.customer_name || '',
        store_id: storeId,
        total_amount: totalReturn,
        reason: returnReason || '',
        status: isAutoApproved ? 'completed' : 'pending_approval',
        created_by: userProfile?.id || null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending_create',
        device_id: '',
        branch_id: null,
        version: 1,
        last_synced_at: null,
      } as any;
      await db.sales_returns.add(returnRecord);
      await syncQueue.enqueue('sales_returns', 'INSERT', returnId, returnRecord);

      const returnItemEntities: any[] = itemsToReturn.map(item => ({
        id: crypto.randomUUID(),
        return_id: returnId,
        sale_item_id: item.sale_item_id || '',
        product_id: item.product_id,
        product_name: item.product_name,
        original_qty: item.quantity,
        return_qty: item.quantity,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending_create',
        device_id: '',
        branch_id: null,
        version: 1,
        last_synced_at: null,
      }));
      await db.return_items.bulkAdd(returnItemEntities);
      for (const ri of returnItemEntities) {
        await syncQueue.enqueue('return_items', 'INSERT', ri.id, ri);
      }

      if (isAutoApproved) {
        // Update stock for each returned item
        for (const item of itemsToReturn) {
          const stockData = await db.product_stock
            .where('[product_id+store_id]')
            .equals([item.product_id, storeId])
            .first();
          const currentQty = (stockData as any)?.stock_quantity || 0;
          const newQty = currentQty + item.quantity;
          const existingStock = await db.product_stock
            .where('[product_id+store_id]')
            .equals([item.product_id, storeId])
            .first();
          if (existingStock) {
            await db.product_stock.update(existingStock.id, { stock_quantity: newQty, sync_status: 'pending_update', updated_at: now } as any);
            await syncQueue.enqueue('product_stock', 'UPDATE', existingStock.id, { stock_quantity: newQty }, { id: existingStock.id });
          } else {
            const stockId = crypto.randomUUID();
            await db.product_stock.add({
              id: stockId, product_id: item.product_id, store_id: storeId,
              stock_quantity: newQty, created_at: now, updated_at: now, deleted_at: null,
              sync_status: 'pending_create', device_id: '', branch_id: null, version: 1, last_synced_at: null,
            } as any);
            await syncQueue.enqueue('product_stock', 'INSERT', stockId, { product_id: item.product_id, store_id: storeId, stock_quantity: newQty });
          }
          const txnId = crypto.randomUUID();
          await db.stock_transactions.add({
            id: txnId, product_id: item.product_id, store_id: storeId,
            transaction_type: 'return', quantity: item.quantity,
            previous_quantity: currentQty, new_quantity: newQty,
            unit_cost: item.unit_price, total_cost: item.subtotal,
            reference_number: selectedSale.invoice_number || '',
            notes: `Return for invoice ${selectedSale.invoice_number}`,
            created_at: now, updated_at: now, deleted_at: null,
            sync_status: 'pending_create', device_id: '', branch_id: null, version: 1, last_synced_at: null,
          } as any);
          await syncQueue.enqueue('stock_transactions', 'INSERT', txnId, { product_id: item.product_id, store_id: storeId, transaction_type: 'return', quantity: item.quantity });
        }

        const isFullReturn = totalReturn >= (selectedSale.total_amount || 0);
        try {
          const newStatus = isFullReturn ? 'refunded' : 'completed';
          await db.sales.update(selectedSale.id, { status: newStatus, sync_status: 'pending_update', updated_at: now } as any);
          await syncQueue.enqueue('sales', 'UPDATE', selectedSale.id, { status: newStatus }, { id: selectedSale.id });
        } catch (updateErr) { console.error('Error updating sale:', updateErr); }
      } else {
        await createApprovalNotification(returnId, totalReturn);
      }

      const storeName = stores.find(s => s.id === storeId)?.name_en || 'Store';
      setPrintReturn({
        return_id: returnRecord.id, created_at: returnRecord.created_at,
        invoice_number: selectedSale.invoice_number,
        customer_name: selectedSale.customer_name,
        total_amount: totalReturn, reason: returnReason,
        items: itemsToReturn, store_name: storeName,
      });

      setView('success');
      fetchSales();
      fetchReturns();
      if (!isAutoApproved) fetchPendingApprovals();
    } catch (err: any) {
      console.error('Error processing return:', err);
      setError('Error processing return: ' + err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Admin approve return
  const approveReturn = async (ret: any) => {
    setProcessing(true);
    try {
      const now = new Date().toISOString();
      await db.sales_returns.update(ret.id, { status: 'completed', sync_status: 'pending_update', updated_at: now } as any);
      await syncQueue.enqueue('sales_returns', 'UPDATE', ret.id, { status: 'completed' }, { id: ret.id });
      
      const items = await db.return_items
        .where('return_id').equals(ret.id)
        .filter((i: any) => !i.deleted_at)
        .toArray();

      const storeId = ret.store_id;
      for (const item of items as any[]) {
        const currentQty = (item as any).stock_data?.stock_quantity || 0;
        const newQty = currentQty + item.return_qty;
        const existingStock = await db.product_stock
          .where('[product_id+store_id]')
          .equals([item.product_id, storeId])
          .first();
        if (existingStock) {
          await db.product_stock.update(existingStock.id, { stock_quantity: newQty, sync_status: 'pending_update', updated_at: now } as any);
          await syncQueue.enqueue('product_stock', 'UPDATE', existingStock.id, { stock_quantity: newQty }, { id: existingStock.id });
        } else {
          const stockId = crypto.randomUUID();
          await db.product_stock.add({
            id: stockId, product_id: item.product_id, store_id: storeId,
            stock_quantity: newQty, created_at: now, updated_at: now, deleted_at: null,
            sync_status: 'pending_create', device_id: '', branch_id: null, version: 1, last_synced_at: null,
          } as any);
          await syncQueue.enqueue('product_stock', 'INSERT', stockId, { product_id: item.product_id, store_id: storeId, stock_quantity: newQty });
        }
        const txnId = crypto.randomUUID();
        await db.stock_transactions.add({
          id: txnId, product_id: item.product_id, store_id: storeId,
          transaction_type: 'return', quantity: item.return_qty,
          previous_quantity: currentQty, new_quantity: newQty,
          unit_cost: item.unit_price, total_cost: item.subtotal,
          reference_number: ret.invoice_number || '',
          notes: `Return approved for invoice ${ret.invoice_number}`,
          created_at: now, updated_at: now, deleted_at: null,
          sync_status: 'pending_create', device_id: '', branch_id: null, version: 1, last_synced_at: null,
        } as any);
        await syncQueue.enqueue('stock_transactions', 'INSERT', txnId, { product_id: item.product_id, store_id: storeId, transaction_type: 'return', quantity: item.return_qty });
      }

      if (ret.sale_id) {
        try {
          await db.sales.update(ret.sale_id, { status: 'refunded', sync_status: 'pending_update', updated_at: now } as any);
          await syncQueue.enqueue('sales', 'UPDATE', ret.sale_id, { status: 'refunded' }, { id: ret.sale_id });
        } catch {}
      }

      fetchPendingApprovals();
      fetchReturns();
    } catch (err: any) {
      console.error('Error approving return:', err);
      setError('Error approving return: ' + err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Admin reject return
  const rejectReturn = async (ret: any) => {
    setProcessing(true);
    try {
      await db.sales_returns.update(ret.id, { status: 'rejected', sync_status: 'pending_update', updated_at: new Date().toISOString() } as any);
      await syncQueue.enqueue('sales_returns', 'UPDATE', ret.id, { status: 'rejected' }, { id: ret.id });
      fetchPendingApprovals();
      fetchReturns();
    } catch (err: any) {
      console.error('Error rejecting return:', err);
    } finally {
      setProcessing(false);
    }
  };

  // Fetch returns pending approval (admin only)
  const fetchPendingApprovals = async () => {
    if (!isAdmin) return;
    setLoadingApprovals(true);
    try {
      let pending = await db.sales_returns
        .where('status').equals('pending_approval')
        .filter((r: any) => !r.deleted_at)
        .toArray();

      if (selectedStore) {
        pending = pending.filter(r => r.store_id === selectedStore);
      } else if (userProfile?.store_id) {
        pending = pending.filter(r => r.store_id === userProfile.store_id);
      }
      const enriched = await Promise.all(pending.map(async (ret: any) => {
        const sale = ret.sale_id ? await db.sales.where('id').equals(ret.sale_id).first() : null;
        const items = await db.return_items
          .where('return_id').equals(ret.id)
          .filter((i: any) => !i.deleted_at)
          .toArray();
        return {
          ...ret,
          sales: sale ? { invoice_number: sale.invoice_number, customer_name: sale.customer_name } : null,
          items: items.map((i: any) => ({ product_name: i.product_name, quantity: i.return_qty, unit_price: i.unit_price, subtotal: i.subtotal })),
        };
      }));
      setPendingApprovals(enriched);
    } catch (err) { console.error('Error fetching pending approvals:', err); }
    finally { setLoadingApprovals(false); }
  };

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;
  const formatDate = (date: string) => date ? new Date(date).toLocaleDateString() : '';

  // Reset and go back
  const resetForm = () => {
    setSelectedSale(null);
    setReturnItems([]);
    setReturnReason('');
    setError(null);
    setView('list');
  };

  // ===== VIEWS =====

  // 1. List View - Show returns history
  if (view === 'list') {
    return (
      <div className="p-6 space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <RotateCcw className="w-8 h-8 text-primary-600" />
              Sales Returns
              {isAdmin && notificationCount > 0 && (
                <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-xs font-bold rounded-full">
                  {notificationCount} pending
                </span>
              )}
            </h1>
            <p className="text-gray-500 mt-1">Process returns for completed sales</p>
          </div>
          <button
            onClick={() => setView('select-sale')}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 shadow-lg font-semibold"
          >
            <Plus className="w-5 h-5" />
            New Return
          </button>
        </div>

        {/* Store filter for admin */}
        {isAdmin && stores.length > 1 && (
          <div className="bg-blue-50 border border-blue-100 px-4 py-3 rounded-xl flex items-center gap-3">
            <Store className="w-5 h-5 text-blue-600" />
            <select
              value={selectedStore}
              onChange={e => setSelectedStore(e.target.value)}
              className="px-3 py-1.5 border border-blue-200 rounded-lg bg-white text-sm font-medium"
            >
              <option value="">All Stores</option>
              {stores.map(s => (
                <option key={s.id} value={s.id}>{s.name_en}</option>
              ))}
            </select>
          </div>
        )}

        {/* Search and Filters */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input type="text" placeholder="Search by invoice, customer, reason..." value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500">From</label>
              <input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500">To</label>
              <input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500">Status</label>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                <option value="">All</option>
                <option value="completed">Completed</option>
                <option value="pending_approval">Pending</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>
        </div>

        {/* Pending Approvals (admin only) */}
        {isAdmin && pendingApprovals.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-amber-200">
              <h2 className="text-lg font-semibold text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-5 h-5" />
                Pending Approvals ({pendingApprovals.length})
              </h2>
            </div>
            {loadingApprovals ? (
              <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin text-amber-600 mx-auto" /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-amber-100">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-amber-700">Return #</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-amber-700">Date</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-amber-700">Invoice</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-amber-700">Customer</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-amber-700">Amount</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-amber-700">Reason</th>
                      <th className="px-6 py-3 text-right text-xs font-semibold text-amber-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {pendingApprovals.map((ret: any) => (
                      <tr key={ret.id} className="hover:bg-amber-50">
                        <td className="px-6 py-4 font-mono font-medium text-amber-900">{ret.id.slice(0, 8).toUpperCase()}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{formatDate(ret.created_at)}</td>
                        <td className="px-6 py-4 text-sm font-medium">{(ret as any).sales?.invoice_number || '-'}</td>
                        <td className="px-6 py-4 text-sm">{(ret as any).sales?.customer_name || '-'}</td>
                        <td className="px-6 py-4 font-semibold text-red-600">{formatCurrency(ret.total_amount)}</td>
                        <td className="px-6 py-4 text-sm text-gray-500">{ret.reason || '-'}</td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button onClick={() => approveReturn(ret)} disabled={processing}
                              className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50">
                              Approve
                            </button>
                            <button onClick={() => rejectReturn(ret)} disabled={processing}
                              className="px-3 py-1.5 bg-red-600 text-white text-xs font-medium rounded-lg hover:bg-red-700 disabled:opacity-50">
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Returns History */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-lg font-semibold text-gray-900">Return History</h2>
          </div>
          
          {loadingReturns ? (
            <div className="p-12 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" />
              <p className="mt-4 text-gray-500">Loading returns...</p>
            </div>
          ) : filteredReturns.length === 0 ? (
            <div className="p-12 text-center">
              <RotateCcw className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">No returns found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Return #</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Invoice #</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Customer</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Amount</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Reason</th>
                    <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReturns.map((ret: any) => (
                    <tr key={ret.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <span className="font-mono font-medium text-gray-900">{ret.id.slice(0, 8).toUpperCase()}</span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{formatDate(ret.created_at)}</td>
                      <td className="px-6 py-4">
                        <span className="font-mono text-sm text-gray-900">{(ret as any).sales?.invoice_number || '-'}</span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-900">{(ret as any).sales?.customer_name || '-'}</td>
                      <td className="px-6 py-4 font-semibold text-red-600">{formatCurrency(ret.total_amount)}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                          ret.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                          ret.status === 'pending_approval' ? 'bg-amber-100 text-amber-700' :
                          ret.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {ret.status === 'pending_approval' ? 'Pending' : ret.status === 'completed' ? 'Completed' : ret.status === 'rejected' ? 'Rejected' : ret.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">{ret.reason || '-'}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setPrintReturn({
                                return_id: ret.id,
                                created_at: ret.created_at,
                                invoice_number: ret.sales?.invoice_number || '',
                                customer_name: ret.sales?.customer_name || '',
                                total_amount: ret.total_amount,
                                reason: ret.reason,
                                items: ret.items || [],
                                store_name: stores.find(s => s.id === ret.store_id)?.name_en || 'Store',
                              });
                              setView('print');
                            }}
                            className="text-blue-600 hover:text-blue-800 p-1" title="View"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button onClick={() => printReturnFromList(ret)} className="text-primary-600 hover:text-primary-800 p-1" title="Print">
                            <Printer className="w-4 h-4" />
                          </button>
                          <button onClick={() => downloadReturnPDF(ret)} className="text-emerald-600 hover:text-emerald-800 p-1" title="Download PDF">
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. Select Sale View
  if (view === 'select-sale') {
    return (
      <div className="p-6">
        <button onClick={() => { setSearchTerm(''); setView('list'); }} className="flex items-center gap-2 text-gray-600 mb-6 hover:text-gray-900">
          <ArrowLeft className="w-5 h-5" /> Back to Returns
        </button>

        <div className="mb-6">
          <h2 className="text-2xl font-bold text-gray-900">Select Sale to Return</h2>
          <p className="text-gray-500 mt-1">Choose a completed sale to process a return</p>
        </div>

        {/* Store filter for admin */}
        {isAdmin && stores.length > 1 && (
          <div className="mb-6 bg-blue-50 border border-blue-100 px-4 py-3 rounded-xl flex items-center gap-3">
            <Store className="w-5 h-5 text-blue-600" />
            <select
              value={selectedStore}
              onChange={e => setSelectedStore(e.target.value)}
              className="px-3 py-1.5 border border-blue-200 rounded-lg bg-white text-sm font-medium"
            >
              <option value="">All Stores</option>
              {stores.map(s => (
                <option key={s.id} value={s.id}>{s.name_en}</option>
              ))}
            </select>
          </div>
        )}

        {/* Search */}
        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search by invoice number or customer..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>

        {/* Sales List */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" />
            </div>
          ) : filteredSales.length === 0 ? (
            <div className="p-12 text-center">
              <Receipt className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">No completed sales found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Invoice #</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Customer</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Type</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Total</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Paid</th>
                    <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSales.map(sale => (
                    <tr key={sale.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <span className="font-mono font-medium text-gray-900">{sale.invoice_number}</span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{formatDate(sale.created_at)}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{sale.customer_name}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                          sale.sale_type === 'cash' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                        }`}>
                          {sale.sale_type === 'cash' ? 'Cash' : 'Installment'}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-gray-900">{formatCurrency(sale.total_amount)}</td>
                      <td className="px-6 py-4 text-sm text-emerald-600 font-medium">{formatCurrency(sale.paid_amount)}</td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => selectSale(sale)}
                          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-medium"
                        >
                          Select
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. Process Return View
  if (view === 'process-return' && selectedSale) {
    return (
      <div className="p-6">
        <button onClick={resetForm} className="flex items-center gap-2 text-gray-600 mb-6 hover:text-gray-900">
          <ArrowLeft className="w-5 h-5" /> Back to Select Sale
        </button>

        {/* Error Banner */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl mb-6 flex items-center gap-2">
            <X className="w-5 h-5" />
            <span>{error}</span>
            <button onClick={() => setError(null)} className="ml-auto text-red-500 hover:text-red-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Return Items */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="text-lg font-semibold text-gray-900">Return Items</h2>
                <p className="text-sm text-gray-500">Invoice #{selectedSale.invoice_number}</p>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Product</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Original Qty</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Return Qty</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Unit Price</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {returnItems.map(item => (
                      <tr key={item.sale_item_id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{item.product_name}</td>
                        <td className="px-6 py-4 text-gray-600">{item.original_qty}</td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => updateReturnQty(item.product_id, item.return_qty - 1)}
                              disabled={item.return_qty === 0}
                              className="p-1 border rounded hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-12 text-center font-medium">{item.return_qty}</span>
                            <button
                              onClick={() => updateReturnQty(item.product_id, item.return_qty + 1)}
                              disabled={item.return_qty >= item.original_qty}
                              className="p-1 border rounded hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-gray-600">{formatCurrency(item.unit_price)}</td>
                        <td className="px-6 py-4 font-semibold text-red-600">{formatCurrency(item.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Reason */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <h3 className="font-semibold text-gray-900 mb-3">Return Reason (Optional)</h3>
              <textarea
                value={returnReason}
                onChange={e => setReturnReason(e.target.value)}
                placeholder="Enter reason for return..."
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                rows={3}
              />
            </div>
          </div>

          {/* Summary */}
          <div className="space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sticky top-6">
              <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-primary-600" />
                Return Summary
              </h3>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-600">Invoice #</span>
                  <span className="font-medium">{selectedSale.invoice_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Customer</span>
                  <span className="font-medium">{selectedSale.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Original Total</span>
                  <span className="font-medium">{formatCurrency(selectedSale.total_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Already Paid</span>
                  <span className="font-medium text-emerald-600">{formatCurrency(selectedSale.paid_amount)}</span>
                </div>
              </div>

              <div className="border-t pt-4 mt-4">
                <div className="flex justify-between items-center">
                  <span className="text-gray-700 font-semibold">Return Total</span>
                  <span className="text-2xl font-bold text-red-600">{formatCurrency(totalReturn)}</span>
                </div>
              </div>

              {/* Warning */}
              {!hasReturnItems && (
                <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <p className="text-sm text-amber-700">Please select items to return</p>
                </div>
              )}

              <button
                onClick={processReturn}
                disabled={processing || !hasReturnItems}
                className="w-full mt-6 flex items-center justify-center gap-2 bg-primary-600 text-white py-3 px-4 rounded-xl font-semibold hover:bg-primary-700 disabled:opacity-50 transition-colors"
              >
                {processing ? <><Loader2 className="w-5 h-5 animate-spin" /> Processing...</> : <><CheckCircle className="w-5 h-5" /> Process Return</>}
              </button>
              
              <button
                onClick={resetForm}
                disabled={processing}
                className="w-full mt-3 py-2 text-gray-600 hover:text-gray-900"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Success View
  if (view === 'success') {
    return (
      <div className="p-6">
        <div className="max-w-2xl mx-auto">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-emerald-600" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">Return Processed!</h2>
              <p className="text-gray-500">
                {isAdmin
                  ? 'The return has been processed successfully. Stock has been updated.'
                  : 'The return has been submitted for admin approval. Stock will be updated once approved.'}
              </p>
            </div>
            
            {selectedSale && (
              <div className="bg-slate-50 rounded-xl p-4 mb-6">
                <div className="flex justify-between mb-2">
                  <span className="text-gray-600">Invoice #</span>
                  <span className="font-medium">{selectedSale.invoice_number}</span>
                </div>
                <div className="flex justify-between mb-2">
                  <span className="text-gray-600">Customer</span>
                  <span className="font-medium">{selectedSale.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Return Amount</span>
                  <span className="font-bold text-red-600">{formatCurrency(totalReturn)}</span>
                </div>
              </div>
            )}

            {/* Returned Items */}
            {printReturn && printReturn.items.length > 0 && (
              <div className="mb-6">
                <h3 className="font-semibold text-gray-900 mb-3">Returned Items</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2 text-left font-medium text-slate-600">Product</th>
                        <th className="px-4 py-2 text-center font-medium text-slate-600">Qty</th>
                        <th className="px-4 py-2 text-right font-medium text-slate-600">Unit Price</th>
                        <th className="px-4 py-2 text-right font-medium text-slate-600">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {printReturn.items.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2 font-medium text-gray-900">{item.product_name}</td>
                          <td className="px-4 py-2 text-center text-gray-600">{item.quantity}</td>
                          <td className="px-4 py-2 text-right text-gray-600">{formatCurrency(item.unit_price)}</td>
                          <td className="px-4 py-2 text-right font-semibold text-red-600">{formatCurrency(item.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-red-200">
                      <tr>
                        <td colSpan={3} className="px-4 py-2 text-right font-bold text-gray-900">Total Refund:</td>
                        <td className="px-4 py-2 text-right font-bold text-red-600">{formatCurrency(totalReturn)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => {
                  if (printReturn) setView('print');
                }}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
              <button
                onClick={async () => {
                  if (!printReturn) return;
                  setView('print');
                  setTimeout(() => window.print(), 500);
                }}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <FileText className="w-4 h-4" />
                PDF
              </button>
              <button
                onClick={() => setView('select-sale')}
                className="flex-1 px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Process Another Return
              </button>
              <button
                onClick={resetForm}
                className="flex-1 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
              >
                View Returns
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 5. Print Return Invoice View
  if (view === 'print' && printReturn) {
    const companyName = companySettings?.company_name || 'Selim ERP';
    const companyAddress = companySettings?.company_address || '';
    const companyPhone = companySettings?.company_phone || '';
    const companyTaxNumber = companySettings?.company_tax_number || '';
    const companyLogo = companySettings?.logo_url || '';
    const receiptFooter = companySettings?.receipt_footer || 'Thank you!';

    const handlePrint = () => {
      window.print();
    };

    const handlePrintNormal = () => {
      setPrintFormat('normal');
    };

    const handlePrintThermal = () => {
      setPrintFormat('thermal');
    };

    return (
      <div className="p-6">
        <div className={`max-w-3xl mx-auto ${printFormat === 'thermal' ? 'max-w-sm' : ''}`}>
          {/* Print Dialog */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-6 print:hidden">
            <div className="p-6 border-b border-slate-200">
              <h2 className="text-xl font-bold text-gray-900">Return Invoice Created!</h2>
              <p className="text-gray-500 mt-1">Return #{printReturn.return_id.slice(0, 8).toUpperCase()}</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex gap-2">
                <button
                  onClick={handlePrintNormal}
                  className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold ${
                    printFormat === 'normal' ? 'bg-primary-600 text-white' : 'bg-slate-100 text-gray-700 hover:bg-slate-200'
                  }`}
                >
                  <Printer className="w-5 h-5" />
                  Normal
                </button>
                <button
                  onClick={handlePrintThermal}
                  className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold ${
                    printFormat === 'thermal' ? 'bg-primary-600 text-white' : 'bg-slate-100 text-gray-700 hover:bg-slate-200'
                  }`}
                >
                  <Printer className="w-5 h-5" />
                  Thermal
                </button>
              </div>
              <div className="flex gap-4">
                <button
                  onClick={handlePrint}
                  className="flex-1 flex items-center justify-center gap-2 bg-primary-600 text-white py-3 px-4 rounded-xl font-semibold hover:bg-primary-700"
                >
                  <Printer className="w-5 h-5" />
                  Print
                </button>
                <button
                  onClick={() => {
                    window.print();
                  }}
                  className="flex-1 flex items-center justify-center gap-2 bg-red-600 text-white py-3 px-4 rounded-xl font-semibold hover:bg-red-700"
                >
                  <FileText className="w-5 h-5" />
                  Download PDF
                </button>
                <button
                  onClick={() => { setPrintReturn(null); resetForm(); }}
                  className="flex-1 flex items-center justify-center gap-2 bg-slate-100 text-gray-700 py-3 px-4 rounded-xl font-semibold hover:bg-slate-200"
                >
                  Done
                </button>
              </div>
            </div>
          </div>

          {/* Thermal Print View */}
          {printFormat === 'thermal' ? (
            <div className="bg-white rounded-lg shadow-sm border-2 border-red-600 overflow-hidden print:border-0 print:shadow-none">
              <div className="p-4 text-center bg-red-600 text-white">
                <p className="font-bold text-lg border-b-2 border-red-400 pb-2 mb-2">RETURN INVOICE</p>
                <p className="font-mono text-sm">#{printReturn.return_id.slice(0, 8).toUpperCase()}</p>
                <p className="text-xs text-red-200">{formatDate(printReturn.created_at)}</p>
              </div>
              <div className="p-4 text-center">
                {companyLogo ? (
                  <div>
                    <img src={companyLogo} alt="Logo" className="h-16 mx-auto mb-1 object-contain" />
                    <p className="font-bold text-lg border-b-2 border-black pb-2 mb-2">{companyName}</p>
                  </div>
                ) : (
                  <p className="font-bold">{companyName}</p>
                )}
                {companyAddress && <p className="text-sm">{companyAddress}</p>}
                {companyPhone && <p className="text-sm">Tel: {companyPhone}</p>}
                {companyTaxNumber && <p className="text-sm">Tax #: {companyTaxNumber}</p>}
              </div>
              <div className="px-4 pb-4">
                <p className="text-sm border-b border-dashed border-gray-400 pb-2 mb-2">
                  <span className="font-semibold">Original Invoice:</span> {printReturn.invoice_number}<br />
                  <span className="font-semibold">Customer:</span> {printReturn.customer_name}
                </p>
                <table className="w-full text-sm">
                  <tbody>
                    {printReturn.items.map((item, idx) => (
                      <tr key={idx} className="border-b border-dashed border-gray-300">
                        <td className="py-1">{item.product_name} x{item.quantity}</td>
                        <td className="py-1 text-right">{formatCurrency(item.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-3 pt-2 border-t-2 border-red-600">
                  <div className="flex justify-between font-bold text-lg text-red-600">
                    <span>REFUND:</span>
                    <span>{formatCurrency(printReturn.total_amount)}</span>
                  </div>
                </div>
                {printReturn.reason && (
                  <p className="text-xs mt-2 p-2 bg-gray-100 rounded">
                    <span className="font-semibold">Reason:</span> {printReturn.reason}
                  </p>
                )}
                <p className="text-center text-xs mt-3 pt-2 border-t border-dashed border-gray-400">{receiptFooter}</p>
              </div>
            </div>
          ) : (
            /* Normal Print View */
            <div className="bg-white rounded-2xl shadow-sm border-2 border-red-600 overflow-hidden print:border-0 print:shadow-none">
              <div className="bg-red-600 p-6 text-white">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    {companyLogo ? (
                      <div className="flex flex-col items-start">
                        <img src={companyLogo} alt="Logo" className="h-20 object-contain" />
                        <p className="font-bold text-lg mt-2">{companyName}</p>
                      </div>
                    ) : (
                      <h2 className="text-2xl font-bold">RETURN INVOICE</h2>
                    )}
                    <p className="text-red-200 mt-1">#{printReturn.return_id.slice(0, 8).toUpperCase()}</p>
                  </div>
                  <div className="text-right">
                    {!companyLogo && <p className="font-bold text-lg">{companyName}</p>}
                    {companyTaxNumber && <p className="text-red-200 text-sm">Tax #: {companyTaxNumber}</p>}
                    <p className="text-red-200 text-sm">{printReturn.store_name}</p>
                    <p className="text-red-200 text-sm">{formatDate(printReturn.created_at)}</p>
                  </div>
                </div>
              </div>
              <div className="p-6">
                <div className="mb-6">
                  <p className="text-xs text-gray-500">Original Invoice #</p>
                  <p className="font-semibold text-lg">{printReturn.invoice_number}</p>
                  <p className="text-xs text-gray-500 mt-2">Customer</p>
                  <p className="font-semibold">{printReturn.customer_name}</p>
                </div>

                <table className="w-full mb-6">
                  <thead>
                    <tr className="border-b-2 border-red-600">
                      <th className="text-left py-2">Item</th>
                      <th className="text-center py-2">Qty Returned</th>
                      <th className="text-right py-2">Unit Price</th>
                      <th className="text-right py-2">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {printReturn.items.map((item, idx) => (
                      <tr key={idx} className="border-b border-gray-200">
                        <td className="py-2">{item.product_name}</td>
                        <td className="text-center py-2">{item.quantity}</td>
                        <td className="text-right py-2">{formatCurrency(item.unit_price)}</td>
                        <td className="text-right py-2 font-medium">{formatCurrency(item.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="border-t-2 border-red-600 pt-4">
                  <div className="flex justify-between text-xl font-bold">
                    <span>Total Refund:</span>
                    <span className="text-red-600">{formatCurrency(printReturn.total_amount)}</span>
                  </div>
                </div>

                {printReturn.reason && (
                  <div className="mt-4 p-3 bg-gray-100 rounded-lg">
                    <p className="text-xs text-gray-500">Reason:</p>
                    <p className="text-sm">{printReturn.reason}</p>
                  </div>
                )}

                <div className="mt-8 pt-4 border-t border-gray-200 text-center text-sm text-gray-500">
                  <p>{receiptFooter}</p>
                  <p>Printed on: {new Date().toLocaleString()}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
