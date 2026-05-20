import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import { 
  Search, Plus, Trash2, Edit, Check, Loader2, AlertTriangle, 
  Users, Package, CreditCard, Calendar, BarChart2, X, FileText, Printer, Download
} from 'lucide-react';

async function dbAdd(table: string, data: any) {
  const entity = { ...createBaseEntity(), ...data, sync_status: 'pending_create' as const };
  await db.table(table).add(entity);
  await syncQueue.enqueue(table, 'create', entity.id, entity);
  return entity.id;
}
async function dbUpdate(table: string, id: string, data: any) {
  const existing = await db.table(table).get(id);
  if (!existing) { console.warn(`dbUpdate: ${table}/${id} not found`); return; }
  const updated = markUpdated(existing);
  await db.table(table).update(id, { ...data, sync_status: 'pending_update' as const, version: updated.version, updated_at: updated.updated_at });
  await syncQueue.enqueue(table, 'update', id, { ...existing, ...data });
}
async function dbSoftDelete(table: string, id: string) {
  const existing = await db.table(table).get(id);
  if (!existing) return;
  const deleted = markDeleted(existing);
  await db.table(table).update(id, { deleted_at: deleted.deleted_at, sync_status: 'pending_delete' as const, version: deleted.version, updated_at: deleted.updated_at });
  await syncQueue.enqueue(table, 'delete', id, { id });
}

interface Sale {
  id: string;
  invoice_number?: string;
  date: string;
  customer_name: string;
  customer_phone?: string;
  employee_name?: string;
  store_name?: string;
  type: 'cash' | 'installment';
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  down_payment: number;
  payment_method?: string;
  status: 'pending' | 'completed' | 'cancelled' | 'refunded';
  returned?: boolean;
}

interface SaleItem {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
}

export default function SalesInvoices() {
  const { userProfile } = useAuth();
  const [sales, setSales] = useState<Sale[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddSale, setShowAddSale] = useState(false);
  const [showEditSale, setShowEditSale] = useState(false);
  const [editSale, setEditSale] = useState<Sale | null>(null);
  const [showDetailsSale, setShowDetailsSale] = useState(false);
  const [detailsSale, setDetailsSale] = useState<Sale | null>(null);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [installmentPayments, setInstallmentPayments] = useState<any[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'completed' | 'cancelled' | 'refunded'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Format currency
  const formatCurrency = (amount: number) => {
    return `NAD ${amount.toFixed(2)}`;
  };

  // Fetch sales - filter by user's store
  const fetchSales = async () => {
    try {
      setLoading(true);
      
      let salesData = await db.sales.toArray();
      
      // Filter by user's store if not admin
      if (userProfile?.store_id) {
        salesData = salesData.filter(s => s.store_id === userProfile.store_id);
      }
      
      // Sort by created_at descending
      salesData.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      
      // Fetch related data for lookups
      const [allEmployees, allStores, allCustomers] = await Promise.all([
        db.employees.toArray(),
        db.stores.toArray(),
        db.customers.toArray()
      ]);
      
      const employeeByUserId: Record<string, string> = {};
      const employeeById: Record<string, string> = {};
      allEmployees.forEach(emp => {
        employeeById[emp.id] = emp.full_name;
        if (emp.user_id) employeeByUserId[emp.user_id] = emp.full_name;
      });
      
      const storeMap: Record<string, string> = {};
      allStores.forEach(s => { storeMap[s.id] = s.name_en; });
      
      const customerMap: Record<string, string> = {};
      const customerPhoneMap: Record<string, string> = {};
      allCustomers.forEach(c => {
        customerMap[c.id] = c.name;
        customerPhoneMap[c.id] = c.phone || '';
      });
      
      // Transform data
      const transformedData = salesData.map(sale => ({
        id: sale.id,
        invoice_number: sale.invoice_number,
        date: sale.created_at,
        customer_name: customerMap[sale.customer_id] || sale.customer_name || 'Cash Customer',
        customer_phone: customerPhoneMap[sale.customer_id] || '',
        employee_name: employeeById[(sale as any).employee_id] || employeeByUserId[(sale as any).created_by] || sale.employee_name || userProfile?.full_name || userProfile?.name || 'Cashier',
        store_name: storeMap[sale.store_id] || sale.store_name || 'Unknown Store',
        type: sale.sale_type as 'cash' | 'installment',
        total_amount: sale.total_amount,
        paid_amount: sale.paid_amount || 0,
        remaining_amount: sale.remaining_amount || 0,
        down_payment: sale.down_payment || 0,
        payment_method: sale.payment_method || 'cash',
        status: sale.status as 'pending' | 'completed' | 'cancelled' | 'refunded',
        returned: sale.returned || false
      }));
      
      setSales(transformedData);
    } catch (err) {
      console.error('Error fetching sales:', err);
      setError('Failed to load sales');
    } finally {
      setLoading(false);
    }
  };

  // Fetch customers for dropdowns
  const fetchCustomers = async () => {
    try {
      const data = await db.customers.orderBy('name').toArray();
      setCustomers(data);
    } catch (err) {
      console.error('Error fetching customers:', err);
    }
  };

  // Add sale
  const addSale = async (saleData: Omit<Sale, 'id'>) => {
    try {
      // First get customer ID if provided
      let customerId: string | undefined;
      if (saleData.customer_name && saleData.customer_name !== 'Unknown Customer') {
        const customer = customers.find(c => c.name === saleData.customer_name);
        if (customer) {
          customerId = customer.id;
        }
      }
      
      const id = await dbAdd('sales', {
        customer_id: customerId,
        customer_name: saleData.customer_name,
        type: saleData.type,
        total_amount: saleData.total_amount,
        down_payment: saleData.down_payment,
        status: saleData.status
      });
      
      // Add to local state
      setSales(prev => [{
        id,
        date: saleData.date,
        customer_name: saleData.customer_name,
        type: saleData.type,
        total_amount: saleData.total_amount,
        down_payment: saleData.down_payment,
        status: saleData.status
      }, ...prev]);
      
      setShowAddSale(false);
    } catch (err) {
      console.error('Error adding sale:', err);
      setError('Failed to add sale');
    }
  };

  // Update sale
  const updateSale = async (id: string, saleData: Partial<Sale>) => {
    try {
      // Get customer ID if name changed
      let customerId: string | undefined;
      if (saleData.customer_name) {
        const customer = customers.find(c => c.name === saleData.customer_name);
        if (customer) {
          customerId = customer.id;
        }
      }
      
      const updateData: any = {
        ...(saleData.customer_name !== undefined && { customer_name: saleData.customer_name }),
        ...(saleData.type !== undefined && { type: saleData.type }),
        ...(saleData.total_amount !== undefined && { total_amount: saleData.total_amount }),
        ...(saleData.down_payment !== undefined && { down_payment: saleData.down_payment }),
        ...(saleData.status !== undefined && { status: saleData.status }),
        ...(customerId !== undefined && { customer_id: customerId })
      };
      
      await dbUpdate('sales', id, updateData);
      
      // Update local state
      setSales(prev => 
        prev.map(sale => 
          sale.id === id 
            ? { ...sale, ...saleData } 
            : sale
        )
      );
      
      setShowEditSale(false);
      setEditSale(null);
    } catch (err) {
      console.error('Error updating sale:', err);
      setError('Failed to update sale');
    }
  };

  // Delete sale
  const deleteSale = async (id: string) => {
    try {
      await dbSoftDelete('sales', id);
      
      // Remove from local state
      setSales(prev => prev.filter(sale => sale.id !== id));
    } catch (err) {
      console.error('Error deleting sale:', err);
      setError('Failed to delete sale');
    }
  };

  // View sale details
  const viewSaleDetails = async (sale: Sale) => {
    try {
      setLoadingDetails(true);
      setDetailsSale(sale);
      
      // Fetch sale items for this sale
      const data = await db.sale_items.where('sale_id').equals(sale.id).toArray();
      
      setSaleItems(data || []);
      
      // Fetch installment payments if applicable
      if (sale.type === 'installment') {
        const inst = await db.installments.where('sale_id').equals(sale.id).first();
        if (inst?.id) {
          const ipData = await db.installment_payments.where('installment_id').equals(inst.id).sortBy('payment_date');
          setInstallmentPayments(ipData || []);
        } else {
          setInstallmentPayments([]);
        }
      } else {
        setInstallmentPayments([]);
      }
      
      setShowDetailsSale(true);
    } catch (err) {
      console.error('Error fetching sale details:', err);
      setError('Failed to load sale details');
    } finally {
      setLoadingDetails(false);
    }
  };

  const printInvoice = async (sale: Sale) => {
    try {
      const saleData = await db.sales.where('id').equals(sale.id).first();

      const itemsData = await db.sale_items.where('sale_id').equals(sale.id).toArray();

      const settings = await db.company_settings.limit(1).first();

      // Fetch installment payments if applicable
      let instPayments: any[] = [];
      if (sale.type === 'installment') {
        const inst = await db.installments.where('sale_id').equals(sale.id).first();
        if (inst?.id) {
          const ipData = await db.installment_payments.where('installment_id').equals(inst.id).sortBy('payment_date');
          instPayments = ipData || [];
        }
      }

      const companyName = settings?.company_name || 'Selim ERP';
      const companyAddress = settings?.company_address || '';
      const companyPhone = settings?.company_phone || '';
      const companyTaxNumber = settings?.company_tax_number || '';
      const companyLogo = settings?.logo_url || '';
      const receiptFooter = settings?.receipt_footer || 'Thank you for your business!';
      const paymentMethod = sale.payment_method || 'cash';
      const isThermal = settings?.default_print_format === 'thermal';

      const printWindow = window.open('', '_blank');
      if (!printWindow) return;

      const itemsHtml = (itemsData || []).map((item: any, i: number) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${i + 1}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${item.product_name}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.unit_price).toFixed(2)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.total_price).toFixed(2)}</td>
        </tr>
      `).join('');

      const paymentHtml = sale.type === 'cash'
        ? `<div class="payment-section">
            <h3 style="font-size:14px;color:#4f46e5;margin:0 0 8px 0;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Payment Details</h3>
            <div class="payment-row"><span class="pay-label">Method</span><span class="pay-value capitalize">${paymentMethod}</span></div>
            <div class="payment-row"><span class="pay-label">Amount</span><span class="pay-value">NAD ${Number(sale.paid_amount).toFixed(2)}</span></div>
            <div class="payment-row"><span class="pay-label">Date</span><span class="pay-value">${new Date(sale.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
          </div>`
        : `<div class="payment-section">
            <h3 style="font-size:14px;color:#4f46e5;margin:0 0 8px 0;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Payment Details</h3>
            <div class="sub-payment" style="background:#eef2ff;border-radius:6px;padding:8px;margin-bottom:8px;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#4f46e5;font-weight:600;">Down Payment</p>
              <div class="payment-row"><span class="pay-label">Method</span><span class="pay-value capitalize">${paymentMethod}</span></div>
              <div class="payment-row"><span class="pay-label">Amount</span><span class="pay-value">NAD ${Number(sale.down_payment).toFixed(2)}</span></div>
              <div class="payment-row"><span class="pay-label">Date</span><span class="pay-value">${new Date(sale.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
            </div>
            ${instPayments.length > 0 ? `
            <div style="background:#faf5ff;border-radius:6px;padding:8px;margin-bottom:8px;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#9333ea;font-weight:600;">Installment Payments</p>
              ${instPayments.map(p => `
                <div class="payment-row" style="border-bottom:1px dashed #e9d5ff;padding:4px 0;">
                  <span class="pay-label"><span class="capitalize">${p.payment_method || 'Cash'}</span> — ${new Date(p.payment_date).toLocaleDateString()}</span>
                  <span class="pay-value">NAD ${Number(p.amount).toFixed(2)}</span>
                </div>
              `).join('')}
            </div>` : ''}
            ${sale.remaining_amount > 0 ? `<div style="background:#fffbeb;border-radius:6px;padding:8px;">
              <div class="payment-row"><span style="font-weight:600;color:#d97706;">Remaining Balance</span><span style="font-weight:700;color:#d97706;">NAD ${Number(sale.remaining_amount).toFixed(2)}</span></div>
            </div>` : ''}
          </div>`;

      if (isThermal) {
        const thermalItemsHtml = (itemsData || []).map((item: any, i: number) => `
          <tr>
            <td>${i + 1}</td>
            <td class="item-name">${item.product_name}</td>
            <td class="num">${item.quantity}</td>
            <td class="num">${Number(item.unit_price).toFixed(2)}</td>
            <td class="num">${Number(item.total_price).toFixed(2)}</td>
          </tr>
        `).join('');

        const thermalHtml = `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="utf-8"><title>Invoice ${saleData?.invoice_number || ''}</title>
<style>
  @media print { @page { size: 80mm auto; margin: 3mm; } body { margin:0; -webkit-print-color-adjust: exact; } .no-print { display:none; } }
  body { font-family: Consolas, 'Courier New', monospace; margin:0; padding:6px; color:#111; font-size:11px; }
  .receipt { width: 72mm; margin: 0 auto; background:#fff; }
  .center { text-align:center; }
  .logo { display:block; width:76mm; max-width:100%; height:32mm; object-fit:contain; margin:0 auto 4px auto; }
  h1 { font-size:14px; margin:0 0 4px 0; }
  p { margin:2px 0; }
  .line { border-top:1px dashed #555; margin:6px 0; }
  table { width:100%; border-collapse:collapse; }
  th, td { padding:3px 0; border-bottom:1px dotted #ddd; vertical-align:top; }
  th { font-size:10px; text-align:left; }
  .item-name { max-width:95px; word-break:break-word; }
  .num { text-align:right; white-space:nowrap; }
  .total { font-size:13px; font-weight:700; display:flex; justify-content:space-between; margin-top:6px; }
  .no-print { text-align:center; margin-bottom:8px; }
  .no-print button { background:#4f46e5; color:#fff; border:0; padding:8px 14px; border-radius:6px; cursor:pointer; }
</style></head>
<body>
  <div class="no-print"><button onclick="window.print()">Print Thermal</button></div>
  <div class="receipt">
    <div class="center">
      ${companyLogo ? `<img src="${companyLogo}" alt="Company Logo" class="logo" />` : ''}
      <h1>${companyName}</h1>
      ${companyAddress ? `<p>${companyAddress}</p>` : ''}
      ${companyPhone ? `<p>Phone: ${companyPhone}</p>` : ''}
      ${companyTaxNumber ? `<p>Tax: ${companyTaxNumber}</p>` : ''}
    </div>
    <div class="line"></div>
    <p><strong>Invoice:</strong> ${saleData?.invoice_number || sale.invoice_number || '-'}</p>
    <p><strong>Date:</strong> ${new Date(sale.date).toLocaleString()}</p>
    <p><strong>Customer:</strong> ${sale.customer_name}</p>
    ${sale.customer_phone ? `<p><strong>Phone:</strong> ${sale.customer_phone}</p>` : ''}
    <div class="line"></div>
    <table>
      <thead><tr><th>#</th><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Total</th></tr></thead>
      <tbody>${thermalItemsHtml || '<tr><td colspan="5" class="center">No items</td></tr>'}</tbody>
    </table>
    <div class="total"><span>Total</span><span>NAD ${Number(sale.total_amount).toFixed(2)}</span></div>
    <p><strong>Paid:</strong> NAD ${Number(sale.paid_amount).toFixed(2)}</p>
    ${sale.remaining_amount > 0 ? `<p><strong>Remaining:</strong> NAD ${Number(sale.remaining_amount).toFixed(2)}</p>` : ''}
    <p><strong>Payment:</strong> ${paymentMethod}</p>
    <div class="line"></div>
    ${sale.employee_name ? `<p class="center">Attended by: <strong>${sale.employee_name}</strong></p><div class="line"></div>` : ''}
    <p class="center">${receiptFooter}</p>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

        printWindow.document.write(thermalHtml);
        printWindow.document.close();
        return;
      }

      const invoiceHtml = `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="utf-8"><title>Invoice ${saleData?.invoice_number || ''}</title>
<style>
  @media print { @page { margin: 10mm; } body { -webkit-print-color-adjust: exact; } }
  body { font-family: 'Segoe UI', Arial, sans-serif; margin:0; padding:20px; color:#1f2937; }
  .invoice-box { max-width:800px; margin:0 auto; background:#fff; }
  .header { text-align:center; border-bottom:2px solid #4f46e5; padding-bottom:15px; margin-bottom:20px; }
  .logo { display:block; width:250px; max-width:80%; height:140px; object-fit:contain; margin:0 auto 10px auto; }
  .header h1 { margin:0; color:#4f46e5; font-size:24px; }
  .header p { margin:4px 0; color:#6b7280; font-size:13px; }
  .info-row { display:flex; justify-content:space-between; margin-bottom:20px; }
  .info-box { width:48%; }
  .info-box p { margin:3px 0; font-size:13px; }
  .info-box .label { color:#6b7280; }
  .info-box .value { font-weight:600; color:#1f2937; }
  table { width:100%; border-collapse:collapse; margin-bottom:20px; }
  th { background:#4f46e5; color:#fff; padding:10px 8px; font-size:13px; text-align:left; }
  th:first-child { text-align:center; width:40px; }
  th:nth-child(3) { text-align:center; width:60px; }
  th:nth-child(4) { text-align:right; width:100px; }
  th:nth-child(5) { text-align:right; width:120px; }
  .totals { text-align:right; margin-top:10px; }
  .totals p { margin:4px 0; font-size:14px; }
  .totals .grand { font-size:18px; font-weight:700; color:#4f46e5; }
  .payment-section { margin-top:20px; border-top:1px solid #e5e7eb; padding-top:12px; }
  .payment-row { display:flex; justify-content:space-between; align-items:center; padding:3px 0; font-size:13px; }
  .pay-label { color:#6b7280; }
  .pay-value { font-weight:600; color:#1f2937; }
  .capitalize { text-transform:capitalize; }
  .footer { text-align:center; margin-top:30px; padding-top:15px; border-top:1px solid #e5e7eb; color:#6b7280; font-size:12px; }
</style></head>
<body>
  <div class="invoice-box">
    <div class="header">
      ${companyLogo ? `<img src="${companyLogo}" alt="Company Logo" class="logo" />` : ''}
      <h1>${companyName}</h1>
      ${companyAddress ? `<p>${companyAddress}</p>` : ''}
      ${companyPhone ? `<p>Phone: ${companyPhone}</p>` : ''}
      ${companyTaxNumber ? `<p>Tax: ${companyTaxNumber}</p>` : ''}
    </div>

    <div class="info-row">
      <div class="info-box">
        <p class="label">Invoice #</p>
        <p class="value">${saleData?.invoice_number || sale.invoice_number || '-'}</p>
        <p class="label" style="margin-top:8px;">Date</p>
        <p class="value">${new Date(sale.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </div>
      <div class="info-box" style="text-align:right;">
        <p class="label">Customer</p>
        <p class="value">${sale.customer_name}</p>
        ${sale.customer_phone ? `<p class="label" style="margin-top:8px;">Phone</p><p class="value">${sale.customer_phone}</p>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr><th>#</th><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>
      </thead>
      <tbody>${itemsHtml || '<tr><td colspan="5" style="text-align:center;padding:20px;color:#9ca3af;">No items</td></tr>'}</tbody>
    </table>

    <div class="totals">
      <p>Total: <strong>NAD ${Number(sale.total_amount).toFixed(2)}</strong></p>
      <p>Paid: <strong>NAD ${Number(sale.paid_amount).toFixed(2)}</strong></p>
      ${sale.remaining_amount > 0 ? `<p>Remaining: <strong>NAD ${Number(sale.remaining_amount).toFixed(2)}</strong></p>` : ''}
      <p class="grand">Amount Due: <strong>NAD ${Number(sale.remaining_amount > 0 ? sale.remaining_amount : sale.total_amount).toFixed(2)}</strong></p>
    </div>

    ${paymentHtml}

    <div class="footer">
      ${sale.employee_name ? `<p>Attended by: <strong>${sale.employee_name}</strong></p>` : ''}
      <p>${receiptFooter}</p>
    </div>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

      printWindow.document.write(invoiceHtml);
      printWindow.document.close();
    } catch (err) {
      console.error('Error printing invoice:', err);
      setError('Failed to print invoice');
    }
  };

  const downloadInvoicePDF = async (sale: Sale) => {
    try {
      const saleData = await db.sales.where('id').equals(sale.id).first();

      const itemsData = await db.sale_items.where('sale_id').equals(sale.id).toArray();

      const settings = await db.company_settings.limit(1).first();

      // Fetch installment payments if applicable
      let instPayments: any[] = [];
      if (sale.type === 'installment') {
        const inst = await db.installments.where('sale_id').equals(sale.id).first();
        if (inst?.id) {
          const ipData = await db.installment_payments.where('installment_id').equals(inst.id).sortBy('payment_date');
          instPayments = ipData || [];
        }
      }

      const companyName = settings?.company_name || 'Selim ERP';
      const companyAddress = settings?.company_address || '';
      const companyPhone = settings?.company_phone || '';
      const companyTaxNumber = settings?.company_tax_number || '';
      const companyLogo = settings?.logo_url || '';
      const receiptFooter = settings?.receipt_footer || 'Thank you for your business!';
      const invoiceNumber = saleData?.invoice_number || sale.invoice_number || 'N/A';
      const paymentMethod = sale.payment_method || 'cash';

      const itemsHtml = (itemsData || []).map((item: any, i: number) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${i + 1}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${item.product_name}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.unit_price).toFixed(2)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.total_price).toFixed(2)}</td>
        </tr>
      `).join('');

      const paymentHtml = sale.type === 'cash'
        ? `<div class="payment-section">
            <h3 style="font-size:14px;color:#4f46e5;margin:0 0 8px 0;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Payment Details</h3>
            <div class="payment-row"><span class="pay-label">Method</span><span class="pay-value capitalize">${paymentMethod}</span></div>
            <div class="payment-row"><span class="pay-label">Amount</span><span class="pay-value">NAD ${Number(sale.paid_amount).toFixed(2)}</span></div>
            <div class="payment-row"><span class="pay-label">Date</span><span class="pay-value">${new Date(sale.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
          </div>`
        : `<div class="payment-section">
            <h3 style="font-size:14px;color:#4f46e5;margin:0 0 8px 0;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Payment Details</h3>
            <div class="sub-payment" style="background:#eef2ff;border-radius:6px;padding:8px;margin-bottom:8px;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#4f46e5;font-weight:600;">Down Payment</p>
              <div class="payment-row"><span class="pay-label">Method</span><span class="pay-value capitalize">${paymentMethod}</span></div>
              <div class="payment-row"><span class="pay-label">Amount</span><span class="pay-value">NAD ${Number(sale.down_payment).toFixed(2)}</span></div>
              <div class="payment-row"><span class="pay-label">Date</span><span class="pay-value">${new Date(sale.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
            </div>
            ${instPayments.length > 0 ? `
            <div style="background:#faf5ff;border-radius:6px;padding:8px;margin-bottom:8px;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#9333ea;font-weight:600;">Installment Payments</p>
              ${instPayments.map(p => `
                <div class="payment-row" style="border-bottom:1px dashed #e9d5ff;padding:4px 0;">
                  <span class="pay-label"><span class="capitalize">${p.payment_method || 'Cash'}</span> — ${new Date(p.payment_date).toLocaleDateString()}</span>
                  <span class="pay-value">NAD ${Number(p.amount).toFixed(2)}</span>
                </div>
              `).join('')}
            </div>` : ''}
            ${sale.remaining_amount > 0 ? `<div style="background:#fffbeb;border-radius:6px;padding:8px;">
              <div class="payment-row"><span style="font-weight:600;color:#d97706;">Remaining Balance</span><span style="font-weight:700;color:#d97706;">NAD ${Number(sale.remaining_amount).toFixed(2)}</span></div>
            </div>` : ''}
          </div>`;

      const downloadHtml = `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="utf-8"><title>Invoice ${invoiceNumber}</title>
<style>
  @media print { @page { margin: 10mm; } body { -webkit-print-color-adjust: exact; } }
  body { font-family: 'Segoe UI', Arial, sans-serif; margin:0; padding:20px; color:#1f2937; }
  .invoice-box { max-width:800px; margin:0 auto; background:#fff; }
  .header { text-align:center; border-bottom:2px solid #4f46e5; padding-bottom:15px; margin-bottom:20px; }
  .logo { display:block; width:250px; max-width:80%; height:140px; object-fit:contain; margin:0 auto 10px auto; }
  .header h1 { margin:0; color:#4f46e5; font-size:24px; }
  .header p { margin:4px 0; color:#6b7280; font-size:13px; }
  .info-row { display:flex; justify-content:space-between; margin-bottom:20px; }
  .info-box { width:48%; }
  .info-box p { margin:3px 0; font-size:13px; }
  .info-box .label { color:#6b7280; }
  .info-box .value { font-weight:600; color:#1f2937; }
  table { width:100%; border-collapse:collapse; margin-bottom:20px; }
  th { background:#4f46e5; color:#fff; padding:10px 8px; font-size:13px; text-align:left; }
  th:first-child { text-align:center; width:40px; }
  th:nth-child(3) { text-align:center; width:60px; }
  th:nth-child(4) { text-align:right; width:100px; }
  th:nth-child(5) { text-align:right; width:120px; }
  .totals { text-align:right; margin-top:10px; }
  .totals p { margin:4px 0; font-size:14px; }
  .totals .grand { font-size:18px; font-weight:700; color:#4f46e5; }
  .payment-section { margin-top:20px; border-top:1px solid #e5e7eb; padding-top:12px; }
  .payment-row { display:flex; justify-content:space-between; align-items:center; padding:3px 0; font-size:13px; }
  .pay-label { color:#6b7280; }
  .pay-value { font-weight:600; color:#1f2937; }
  .capitalize { text-transform:capitalize; }
  .footer { text-align:center; margin-top:30px; padding-top:15px; border-top:1px solid #e5e7eb; color:#6b7280; font-size:12px; }
  .no-print { text-align:center; margin-bottom:15px; }
  .no-print button { background:#4f46e5; color:#fff; border:none; padding:10px 24px; border-radius:8px; font-size:14px; cursor:pointer; }
  .no-print button:hover { background:#4338ca; }
  @media print { .no-print { display:none; } }
</style></head>
<body>
  <div class="no-print">
    <button onclick="window.print()">Save as PDF / Print</button>
    <p style="color:#6b7280;font-size:12px;margin-top:6px;">Click the button above, then select "Save as PDF" in the print dialog.</p>
  </div>
  <div class="invoice-box">
    <div class="header">
      ${companyLogo ? `<img src="${companyLogo}" alt="Company Logo" class="logo" />` : ''}
      <h1>${companyName}</h1>
      ${companyAddress ? `<p>${companyAddress}</p>` : ''}
      ${companyPhone ? `<p>Phone: ${companyPhone}</p>` : ''}
      ${companyTaxNumber ? `<p>Tax: ${companyTaxNumber}</p>` : ''}
    </div>

    <div class="info-row">
      <div class="info-box">
        <p class="label">Invoice #</p>
        <p class="value">${invoiceNumber}</p>
        <p class="label" style="margin-top:8px;">Date</p>
        <p class="value">${new Date(sale.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </div>
      <div class="info-box" style="text-align:right;">
        <p class="label">Customer</p>
        <p class="value">${sale.customer_name}</p>
        ${sale.customer_phone ? `<p class="label" style="margin-top:8px;">Phone</p><p class="value">${sale.customer_phone}</p>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr><th>#</th><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>
      </thead>
      <tbody>${itemsHtml || '<tr><td colspan="5" style="text-align:center;padding:20px;color:#9ca3af;">No items</td></tr>'}</tbody>
    </table>

    <div class="totals">
      <p>Total: <strong>NAD ${Number(sale.total_amount).toFixed(2)}</strong></p>
      <p>Paid: <strong>NAD ${Number(sale.paid_amount).toFixed(2)}</strong></p>
      ${sale.remaining_amount > 0 ? `<p>Remaining: <strong>NAD ${Number(sale.remaining_amount).toFixed(2)}</strong></p>` : ''}
      <p class="grand">Amount Due: <strong>NAD ${Number(sale.remaining_amount > 0 ? sale.remaining_amount : sale.paid_amount).toFixed(2)}</strong></p>
    </div>

    ${paymentHtml}

    <div class="footer">
      ${sale.employee_name ? `<p>Attended by: <strong>${sale.employee_name}</strong></p>` : ''}
      <p>${receiptFooter}</p>
    </div>
  </div>
</body>
</html>`;

      const blob = new Blob([downloadHtml], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Invoice-${invoiceNumber}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error downloading invoice:', err);
      setError('Failed to download invoice');
    }
  };

  useEffect(() => {
    fetchSales();
    fetchCustomers();
  }, []);

  // Filter sales based on search term, status, and date range
  const filteredSales = sales.filter(sale => {
    const matchesSearch = 
      sale.customer_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      sale.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (sale.invoice_number || '').toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesStatus = 
      filterStatus === 'all' || 
      sale.status === filterStatus;

    const saleDate = new Date(sale.date);
    const matchesDateFrom = !dateFrom || saleDate >= new Date(dateFrom);
    const matchesDateTo = !dateTo || saleDate <= new Date(dateTo + 'T23:59:59');
    
    return matchesSearch && matchesStatus && matchesDateFrom && matchesDateTo;
  });

  // Calculate totals
  const totalSales = sales.reduce((sum, sale) => sum + sale.total_amount, 0);
  const pendingSales = sales.filter(s => s.status === 'pending').reduce((sum, s) => sum + s.total_amount, 0);
  const completedSales = sales.filter(s => s.status === 'completed').reduce((sum, s) => sum + s.total_amount, 0);

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <Loader2 className="w-12 h-12 animate-spin text-indigo-600 mx-auto" />
            <p className="mt-4 text-gray-500 font-medium">Loading sales invoices...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="glass rounded-xl p-6 text-center">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-red-800 mb-2">Error Loading Sales Invoices</h3>
          <p className="text-red-600">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl hover-lift transition-all-smooth">
            <FileText className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Sales Invoices</h1>
            <p className="text-sm text-gray-500">Manage completed sales and invoices</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowAddSale(true)}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-all-smooth flex-1 sm:flex-none"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New Invoice</span>
          </button>
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {/* Total Sales */}
        <div className="glass rounded-xl p-5 hover-lift transition-all-smooth">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <CreditCard className="w-5 h-5 text-emerald-600" />
            </div>
            <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
              Total
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(totalSales)}</p>
          <p className="text-sm text-slate-500 mt-1">Total Sales</p>
        </div>

        {/* Pending Sales */}
        <div className="glass rounded-xl p-5 hover-lift transition-all-smooth">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-1 rounded-full">
              Pending
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(pendingSales)}</p>
          <p className="text-sm text-slate-500 mt-1">Pending</p>
        </div>

        {/* Completed Sales */}
        <div className="glass rounded-xl p-5 hover-lift transition-all-smooth">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <Check className="w-5 h-5 text-emerald-600" />
            </div>
            <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
              Completed
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(completedSales)}</p>
          <p className="text-sm text-slate-500 mt-1">Completed</p>
        </div>
      </div>

      {/* Filters and Search */}
      <div className="glass rounded-xl p-5 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-gray-500" />
              <input
                type="text"
                placeholder="Search invoice or customer..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth w-48 sm:w-64"
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="refunded">Refunded</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">From:</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-2 py-2 border border-slate-200 rounded-lg text-sm w-36"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">To:</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-2 py-2 border border-slate-200 rounded-lg text-sm w-36"
              />
            </div>
          </div>
        </div>
      </div>

      <p className="text-sm text-gray-500 mb-2">Showing {filteredSales.length} of {sales.length} invoices</p>

      {/* Sales Invoices Table */}
      <div className="glass rounded-2xl border border-slate-100 hover-lift transition-all-smooth p-6">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Invoice #</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Date</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Customer</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Store</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Type</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Total</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Paid</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Remaining</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSales.length === 0 ? (
                <tr>
                    <td className="px-6 py-4 text-center text-slate-500" colSpan={10}>
                    No sales invoices found matching your criteria
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50 transition-all-smooth">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <p className="text-sm font-medium text-gray-900">{sale.invoice_number || sale.id.slice(0, 8)}</p>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {new Date(sale.date).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <p className="text-sm font-medium text-gray-900">{sale.customer_name}</p>
                      {sale.employee_name && <p className="text-xs text-slate-500">{sale.employee_name}</p>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {sale.store_name || '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {sale.type === 'cash' ? 'Cash' : 'Installment'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {formatCurrency(sale.total_amount)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-emerald-600">
                      {formatCurrency(sale.paid_amount)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {formatCurrency(sale.remaining_amount)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {sale.status === 'refunded' ? (
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
                          Refunded
                        </span>
                      ) : sale.returned ? (
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-orange-100 text-orange-800">
                          Partial Refund
                        </span>
                      ) : (
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          sale.status === 'pending'
                            ? 'bg-amber-100 text-amber-800'
                            : sale.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-red-100 text-red-800'
                        }`}>
                          {sale.status.charAt(0).toUpperCase() + sale.status.slice(1)}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right text-sm font-medium whitespace-nowrap">
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          onClick={() => printInvoice(sale)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg font-medium text-xs transition-colors"
                          title="Print"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print
                        </button>
                        <button
                          onClick={() => downloadInvoicePDF(sale)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg font-medium text-xs transition-colors"
                          title="Download PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        <button
                          onClick={() => viewSaleDetails(sale)}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"
                          title="View"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setEditSale(sale);
                            setShowEditSale(true);
                          }}
                          className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg"
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => deleteSale(sale.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Sale Modal */}
      <div className={`fixed inset-0 z-50 flex items-center justify-center ${showAddSale ? 'block' : 'hidden'}`}>
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm"></div>
        <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto">
          <div className="glass rounded-2xl border border-slate-100 p-6 mx-4 sm:mx-0">
            <div className="flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
              <h2 className="text-xl font-bold text-gray-900">New Sales Invoice</h2>
              <button
                onClick={() => setShowAddSale(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.target as HTMLFormElement;
                const formData = new FormData(form);
                addSale({
                  customer_name: formData.get('customer') as string || 'Unknown Customer',
                  date: new Date(formData.get('date') as string).toISOString(),
                  type: formData.get('type') as 'cash' | 'installment',
                  total_amount: parseFloat(formData.get('total') as string) || 0,
                  down_payment: parseFloat(formData.get('downPayment') as string) || 0,
                  status: formData.get('status') as 'pending' | 'completed' | 'cancelled'
                });
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Customer</label>
                  <select
                    name="customer"
                    required
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                  >
                    <option value="">Select a customer</option>
                    {customers.map(customer => (
                      <option key={customer.id} value={customer.name}>
                        {customer.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Invoice Date</label>
                  <input
                    type="date"
                    name="date"
                    required
                    defaultValue={new Date().toISOString().split('T')[0]}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                  />
                </div>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Sale Type</label>
                  <select
                    name="type"
                    required
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                  >
                    <option value="cash">Cash</option>
                    <option value="installment">Installment</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
                  <select
                    name="status"
                    required
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                  >
                    <option value="pending">Pending</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Total Amount (NAD)</label>
                  <input
                    type="number"
                    name="total"
                    min="0.01"
                    step="0.01"
                    required
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Down Payment (NAD)</label>
                  <input
                    type="number"
                    name="downPayment"
                    min="0"
                    step="0.01"
                    required
                    defaultValue="0"
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                  />
                </div>
              </div>
              
              <div className="flex justify-end pt-4">
                <button
                  type="button"
                  onClick={() => setShowAddSale(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg hover:bg-slate-50 transition-all-smooth"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-all-smooth"
                >
                  Add Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Edit Sale Modal */}
      <div className={`fixed inset-0 z-50 flex items-center justify-center ${showEditSale ? 'block' : 'hidden'}`}>
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm"></div>
        <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto">
          <div className="glass rounded-2xl border border-slate-100 p-6 mx-4 sm:mx-0">
            <div className="flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
              <h2 className="text-xl font-bold text-gray-900">Edit Sales Invoice</h2>
              <button
                onClick={() => {
                  setShowEditSale(false);
                  setEditSale(null);
                }}
                className="text-gray-500 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editSale) return;
                updateSale(editSale.id, {
                  customer_name: editSale.customer_name,
                  date: editSale.date,
                  type: editSale.type,
                  total_amount: editSale.total_amount,
                  down_payment: editSale.down_payment,
                  status: editSale.status
                });
              }}
              className="space-y-4"
            >
              {editSale && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Customer</label>
                      <select
                        required
                        className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                      >
                        <option value="">Select a customer</option>
                        {customers.map(customer => (
                          <option 
                            key={customer.id} 
                            value={customer.name}
                            selected={customer.name === editSale.customer_name}
                          >
                            {customer.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Invoice Date</label>
                      <input
                        type="date"
                        required
                        value={editSale.date.split('T')[0]}
                        onChange={(e) => {
                          setEditSale(prev => ({
                            ...prev!,
                            date: e.target.value
                          }));
                        }}
                        className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                      />
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Sale Type</label>
                      <select
                        required
                        className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                      >
                        <option value="cash">Cash</option>
                        <option value="installment">Installment</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
                      <select
                        required
                        className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                      >
                        <option value="pending">Pending</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Total Amount (NAD)</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={editSale.total_amount}
                        onChange={(e) => {
                          setEditSale(prev => ({
                            ...prev!,
                            total_amount: parseFloat(e.target.value) || 0
                          }));
                        }}
                        className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Down Payment (NAD)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={editSale.down_payment}
                        onChange={(e) => {
                          setEditSale(prev => ({
                            ...prev!,
                            down_payment: parseFloat(e.target.value) || 0
                          }));
                        }}
                        className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all-smooth"
                      />
                    </div>
                  </div>
                  
                  <div className="flex justify-end pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setShowEditSale(false);
                        setEditSale(null);
                      }}
                      className="px-4 py-2 border border-slate-300 rounded-lg hover:bg-slate-50 transition-all-smooth"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-all-smooth"
                    >
                      Update Invoice
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      </div>

      {/* View Sale Details Modal */}
      {showDetailsSale && detailsSale && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 rounded-lg">
                  <FileText className="w-5 h-5 text-blue-600" />
                </div>
                <h2 className="text-xl font-bold text-gray-900">Invoice Details</h2>
              </div>
              <button
                onClick={() => { setShowDetailsSale(false); setDetailsSale(null); setSaleItems([]); setInstallmentPayments([]); }}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 space-y-4">
              {/* Sale Information */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">Invoice Number</p>
                  <p className="font-medium text-gray-900">{detailsSale.invoice_number || detailsSale.id.slice(0, 8)}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Date</p>
                  <p className="font-medium text-gray-900">{new Date(detailsSale.date).toLocaleDateString()}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Customer</p>
                  <p className="font-medium text-gray-900">{detailsSale.customer_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Employee</p>
                  <p className="font-medium text-gray-900">{detailsSale.employee_name || '-'}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Store</p>
                  <p className="font-medium text-gray-900">{detailsSale.store_name || '-'}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Type</p>
                  <p className="font-medium text-gray-900">{detailsSale.type === 'cash' ? 'Cash' : 'Installment'}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Status</p>
                  {detailsSale.status === 'refunded' ? (
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">Refunded</span>
                  ) : detailsSale.returned ? (
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-orange-100 text-orange-800">Partial Refund</span>
                  ) : (
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      detailsSale.status === 'pending'
                        ? 'bg-amber-100 text-amber-800'
                        : detailsSale.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                    }`}>
                      {detailsSale.status.charAt(0).toUpperCase() + detailsSale.status.slice(1)}
                    </span>
                  )}
                </div>
              </div>

              {/* Sale Items */}
              <div className="border-t border-gray-200 pt-4">
                <h3 className="font-semibold text-gray-900 mb-3">Items</h3>
                {loadingDetails ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  </div>
                ) : saleItems.length > 0 ? (
                  <div className="space-y-2">
                    {saleItems.map((item) => (
                      <div key={item.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                        <div className="flex-1">
                          <p className="font-medium text-gray-900">{item.product_name}</p>
                          <p className="text-sm text-gray-500">Qty: {item.quantity} × {formatCurrency(item.unit_price)}</p>
                        </div>
                        <p className="font-semibold text-gray-900">{formatCurrency(item.total_price)}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-gray-500 text-center py-4">No items found</p>
                )}
              </div>

              {/* Totals */}
              <div className="border-t border-gray-200 pt-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-gray-600">Total</span>
                  <span className="font-medium text-gray-900">{formatCurrency(detailsSale.total_amount)}</span>
                </div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-gray-600">Paid</span>
                  <span className="font-medium text-emerald-600">{formatCurrency(detailsSale.paid_amount)}</span>
                </div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-gray-600">Remaining</span>
                  <span className="font-medium text-gray-900">{formatCurrency(detailsSale.remaining_amount)}</span>
                </div>
              </div>

              {/* Payment Summary */}
              <div className="border-t border-gray-200 pt-4">
                <h3 className="font-semibold text-gray-900 mb-3">Payment Summary</h3>
                {detailsSale.type === 'cash' ? (
                  <div className="bg-gray-50 rounded-lg p-3 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600">Method</span>
                      <span className="font-medium text-gray-900 capitalize">{detailsSale.payment_method || 'Cash'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600">Amount</span>
                      <span className="font-medium text-emerald-600">{formatCurrency(detailsSale.paid_amount)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600">Date</span>
                      <span className="font-medium text-gray-900">{new Date(detailsSale.date).toLocaleDateString()}</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {/* Down payment row */}
                    <div className="bg-blue-50 rounded-lg p-3">
                      <p className="text-xs text-blue-600 font-semibold mb-2">Down Payment</p>
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-gray-600">Method</span>
                          <span className="font-medium text-gray-900 capitalize">{detailsSale.payment_method || 'Cash'}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-gray-600">Amount</span>
                          <span className="font-medium text-emerald-600">{formatCurrency(detailsSale.down_payment)}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-gray-600">Date</span>
                          <span className="font-medium text-gray-900">{new Date(detailsSale.date).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                    {/* Installment payments */}
                    {installmentPayments.length > 0 && (
                      <div className="bg-purple-50 rounded-lg p-3">
                        <p className="text-xs text-purple-600 font-semibold mb-2">Installment Payments</p>
                        <div className="space-y-2">
                          {installmentPayments.map((pmt: any, idx: number) => (
                            <div key={pmt.id || idx} className="flex justify-between items-center text-sm">
                              <div>
                                <span className="text-gray-900 font-medium capitalize">{pmt.payment_method || 'Cash'} </span>
                                <span className="text-gray-500">{new Date(pmt.payment_date).toLocaleDateString()}</span>
                              </div>
                              <span className="font-medium text-emerald-600">{formatCurrency(pmt.amount)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* Remaining */}
                    {detailsSale.remaining_amount > 0 && (
                      <div className="flex justify-between items-center p-3 bg-amber-50 rounded-lg">
                        <span className="text-sm text-amber-700 font-medium">Remaining Balance</span>
                        <span className="font-semibold text-amber-700">{formatCurrency(detailsSale.remaining_amount)}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
