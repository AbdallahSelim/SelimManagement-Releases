import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  CreditCard, Search, X, ChevronLeft, ChevronRight, Loader2,
  Calendar, CheckCircle, Clock, AlertTriangle, Eye, Banknote, Printer,
  Phone, FileText, User
} from 'lucide-react';
import { db } from '../db/database';
import { installmentRepository } from '../db/repositories/InstallmentRepository';

interface PaymentMethodOption {
  id: string;
  name: string;
  type: 'cash_like' | 'bank';
}

interface Installment {
  id: string;
  sale_id: string;
  customer_id: string;
  customer_name?: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  installment_amount: number;
  number_of_months: number;
  months_paid: number;
  down_payment: number;
  due_day: number;
  start_date: string;
  end_date: string;
  next_due_date: string;
  last_payment_date: string;
  status: string;
  created_at: string;
  customers?: { name: string; phone: string; phone2: string; national_id: string };
  sales?: { invoice_number: string; store_id: string; customer_name: string };
}

interface Payment {
  id: string;
  installment_id: string;
  amount: number;
  payment_method: string;
  payment_date: string;
  received_by_name: string;
  reference_number: string;
  notes: string;
  created_at: string;
}

interface SaleItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

const ITEMS_PER_PAGE = 10;

export default function Installments() {
  const { userProfile } = useAuth();
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'name' | 'invoice' | 'phone'>('name');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dueFilter, setDueFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);

  const [selectedInstallment, setSelectedInstallment] = useState<Installment | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);

  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [newNextDueDate, setNewNextDueDate] = useState('');
  const [processing, setProcessing] = useState(false);

  const [showPrintView, setShowPrintView] = useState(false);
  const [printData, setPrintData] = useState<any>(null);
  const [printFormat, setPrintFormat] = useState<'normal' | 'thermal'>('normal');
  const [companySettings, setCompanySettings] = useState<any>(null);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);

  const fetchPaymentMethods = async () => {
    try {
      const data = await db.payment_methods.filter(item => item.is_active === true).toArray();
      setPaymentMethods(data.map(pm => ({ id: pm.id, name: pm.name, type: (pm as any).type || 'cash_like' })));
    } catch (err) { console.error('Error fetching payment methods:', err); }
  };

  const fetchCompanySettings = async () => {
    try {
      const data = await db.company_settings.toArray();
      if (data && data.length > 0) {
        setCompanySettings(data[0]);
        setPrintFormat((data[0] as any).default_print_format || 'normal');
      }
    } catch (err) { console.error('Error fetching company settings:', err); }
  };

  const fetchInstallments = async () => {
    try {
      setLoading(true);
      setInstallments([]);

      let allInstallments = await db.installments.toArray();
      let filtered = allInstallments.filter(i => !i.deleted_at);

      if (statusFilter !== 'all') {
        filtered = filtered.filter(i => i.status === statusFilter);
      }

      if (searchQuery) {
        let matchingIds: Set<string> | null = null;

        if (searchMode === 'name') {
          const customers = await db.customers
            .filter(c => !c.deleted_at && c.name.toLowerCase().includes(searchQuery.toLowerCase()))
            .toArray();
          const custIds = customers.map(c => c.id);
          matchingIds = new Set(filtered.filter(i => custIds.includes(i.customer_id)).map(i => i.id));
        } else if (searchMode === 'invoice') {
          const sales = await db.sales
            .filter(s => !s.deleted_at && s.invoice_number.toLowerCase().includes(searchQuery.toLowerCase()))
            .toArray();
          const saleIds = sales.map(s => s.id);
          matchingIds = new Set(filtered.filter(i => saleIds.includes(i.sale_id)).map(i => i.id));
        } else if (searchMode === 'phone') {
          const customers = await db.customers
            .filter(c => !c.deleted_at && (c.phone || '').toLowerCase().includes(searchQuery.toLowerCase()))
            .toArray();
          const custIds = customers.map(c => c.id);
          matchingIds = new Set(filtered.filter(i => custIds.includes(i.customer_id)).map(i => i.id));
        }

        if (matchingIds) {
          filtered = filtered.filter(i => matchingIds!.has(i.id));
        }
      }

      filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      setTotalCount(filtered.length);

      const from = (currentPage - 1) * ITEMS_PER_PAGE;
      const pageItems = filtered.slice(from, from + ITEMS_PER_PAGE);

      if (pageItems.length > 0) {
        const customerIds = [...new Set(pageItems.map(i => i.customer_id).filter(Boolean))];
        const saleIds = [...new Set(pageItems.map(i => i.sale_id).filter(Boolean))];

        let customersMap: Record<string, any> = {};
        if (customerIds.length > 0) {
          const customersData = await db.customers.where('id').anyOf(customerIds).toArray();
          customersData.forEach(c => { customersMap[c.id] = c; });
        }

        let salesMap: Record<string, any> = {};
        if (saleIds.length > 0) {
          const salesData = await db.sales.where('id').anyOf(saleIds).toArray();
          salesData.forEach(s => { salesMap[s.id] = s; });
        }

        const enrichedData = pageItems.map(inst => ({
          ...inst,
          customers: inst.customer_id ? customersMap[inst.customer_id] : null,
          sales: inst.sale_id ? salesMap[inst.sale_id] : null
        }));

        setInstallments(enrichedData);
      } else {
        setInstallments([]);
      }
    } catch (err: any) {
      console.error('Error fetching installments:', err?.message || err);
      setInstallments([]);
      setTotalCount(0);
    } finally { setLoading(false); }
  };

  useEffect(() => {
    fetchPaymentMethods();
    fetchCompanySettings();
  }, []);

  useEffect(() => { fetchInstallments(); }, [currentPage, searchQuery, searchMode, statusFilter, dueFilter]);

  const fetchPayments = async (installmentId: string) => {
    setLoadingPayments(true);
    try {
      const data = await db.installment_payments
        .where('installment_id')
        .equals(installmentId)
        .toArray();
      setPayments(data.sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime()));
    } catch (err) { console.error('Error fetching payments:', err); }
    finally { setLoadingPayments(false); }
  };

  const fetchSaleItems = async (saleId: string) => {
    try {
      const data = await db.sale_items
        .where('sale_id')
        .equals(saleId)
        .toArray();
      setSaleItems(data.map(i => ({
        product_name: i.product_name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        total_price: i.total_price,
      })));
    } catch (err) { console.error('Error fetching sale items:', err); }
  };

  const openDetail = (inst: Installment) => {
    setSelectedInstallment(inst);
    setShowDetailModal(true);
    setShowPaymentForm(false);
    setShowPrintView(false);
    fetchPayments(inst.id);
    fetchSaleItems(inst.sale_id);
    if (inst.next_due_date) {
      const currentDue = new Date(inst.next_due_date);
      currentDue.setMonth(currentDue.getMonth() + 1);
      setNewNextDueDate(currentDue.toISOString().split('T')[0]);
    } else {
      const nextMonth = new Date();
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      setNewNextDueDate(nextMonth.toISOString().split('T')[0]);
    }
  };

  const recordPayment = async () => {
    if (!selectedInstallment || !paymentAmount) return;
    setProcessing(true);
    try {
      const storeData = selectedInstallment.sale_id
        ? await db.sales.where('id').equals(selectedInstallment.sale_id).first()
        : null;

      await installmentRepository.recordPayment({
        installmentId: selectedInstallment.id,
        amount: parseFloat(paymentAmount),
        paymentMethod: paymentMethod,
        paymentDate: new Date().toISOString().split('T')[0],
        referenceNumber: paymentRef || undefined,
        notes: paymentNotes || undefined,
        storeId: (storeData as any)?.store_id || undefined,
        saleId: selectedInstallment.sale_id,
        receivedBy: userProfile?.id,
        receivedByName: userProfile?.name || 'System',
        customerName: (selectedInstallment as any).customers?.name || selectedInstallment.customer_name || '',
      });

      const storeId = (storeData as any)?.store_id;
      let storeName = 'Main Store';
      let storeAddress = '';
      let storePhone = '';
      if (storeId) {
        try {
          const storeData2 = await db.stores.where('id').equals(storeId).first();
          if (storeData2) {
            storeName = (storeData2 as any).name_en || storeData2.name || 'Main Store';
            storeAddress = (storeData2 as any).address || '';
            storePhone = (storeData2 as any).phone || '';
          }
        } catch (storeErr) { console.log('Store fetch error:', storeErr); }
      }

      const updatedPaid = (selectedInstallment.paid_amount || 0) + parseFloat(paymentAmount);
      const updatedRemaining = Math.max(0, selectedInstallment.total_amount - updatedPaid);
      const customerPhone = (selectedInstallment as any).customers?.phone || '';

      setPrintData({
        invoice_number: (storeData as any)?.invoice_number || selectedInstallment.sale_id.slice(0, 8),
        customer_name: (selectedInstallment as any).customers?.name || selectedInstallment.customer_name || (storeData as any)?.customer_name || '',
        customer_phone: customerPhone,
        store_name: storeName,
        store_address: storeAddress,
        store_phone: storePhone,
        cashier_name: userProfile?.name || 'System',
        total_amount: selectedInstallment.total_amount,
        paid_amount: updatedPaid,
        remaining_amount: updatedRemaining,
        payment_amount: parseFloat(paymentAmount),
        payment_method: paymentMethod,
        payment_date: new Date().toLocaleDateString(),
        next_due_date: newNextDueDate,
        installment_amount: selectedInstallment.installment_amount,
        months_paid: (selectedInstallment.months_paid || 0) + 1,
        number_of_months: selectedInstallment.number_of_months,
      });

      alert('Payment recorded successfully!');
      setPaymentAmount('');
      setPaymentRef('');
      setPaymentNotes('');
      setShowPaymentForm(false);
      fetchPayments(selectedInstallment.id);
      fetchInstallments();
      setShowPrintView(true);
    } catch (err: any) {
      console.error('Error recording payment:', err);
      alert('Failed to record payment: ' + err.message);
    } finally { setProcessing(false); }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-700 flex items-center gap-1"><CheckCircle className="w-3 h-3" />Completed</span>;
      case 'partial': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-700 flex items-center gap-1"><Clock className="w-3 h-3" />Partial</span>;
      case 'overdue': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Overdue</span>;
      default: return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-amber-100 text-amber-700 flex items-center gap-1"><Clock className="w-3 h-3" />Pending</span>;
    }
  };

  const getNextDueDate = (inst: Installment) => {
    if (inst.status === 'completed') return 'Fully Paid';
    if (inst.next_due_date) {
      return new Date(inst.next_due_date).toLocaleDateString();
    }
    const dueDay = inst.due_day || 1;
    const now = new Date();
    let nextDue = new Date(now.getFullYear(), now.getMonth(), dueDay);
    if (nextDue <= now) nextDue.setMonth(nextDue.getMonth() + 1);
    return nextDue.toLocaleDateString();
  };

  const getDaysUntilDue = (inst: Installment) => {
    if (inst.status === 'completed' || !inst.next_due_date) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(inst.next_due_date);
    dueDate.setHours(0, 0, 0, 0);
    const diffTime = dueDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const isOverdue = (inst: Installment) => {
    if (inst.status === 'completed' || !inst.next_due_date) return false;
    return getDaysUntilDue(inst)! < 0;
  };

  const progressPercent = (inst: Installment) => {
    if (inst.total_amount <= 0) return 0;
    return Math.min(100, Math.round(((inst.paid_amount || 0) / inst.total_amount) * 100));
  };

  const formatCurrency = (n: number) => `NAD ${(n || 0).toFixed(2)}`;
  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);

  const companyName = companySettings?.company_name || 'Company';
  const companyAddress = companySettings?.address || '';
  const companyPhone = companySettings?.phone || '';
  const companyTaxNumber = companySettings?.tax_number || '';
  const companyLogo = companySettings?.logo_url || '';
  const receiptFooter = companySettings?.receipt_footer || 'Thank you for your business!';

  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);
  const stats = {
    total: totalCount,
    pending: installments.filter(i => i.status === 'pending').length,
    partial: installments.filter(i => i.status === 'partial').length,
    overdue: installments.filter(i => i.status === 'overdue' || (i.next_due_date && new Date(i.next_due_date) < todayDate)).length,
    dueSoon: installments.filter(i => {
      if (i.status === 'completed' || !i.next_due_date) return false;
      const days = getDaysUntilDue(i);
      return days !== null && days >= 0 && days <= 7;
    }).length,
    totalOutstanding: installments.reduce((s, i) => s + (i.remaining_amount || 0), 0),
  };

  if (showPrintView && printData) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6 print:hidden">
          <h2 className="text-xl font-bold">Payment Receipt</h2>
          <div className="flex items-center gap-3">
            <select
              value={printFormat}
              onChange={e => setPrintFormat(e.target.value as any)}
              className="px-3 py-2 border rounded-lg text-sm"
            >
              <option value="normal">A4 Format</option>
              <option value="thermal">Thermal (80mm)</option>
            </select>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 font-semibold"
            >
              <Printer className="w-5 h-5" /> Print
            </button>
            <button
              onClick={() => { setShowPrintView(false); setPrintData(null); }}
              className="px-4 py-2.5 bg-slate-100 text-gray-700 rounded-xl hover:bg-slate-200"
            >
              Close
            </button>
          </div>
        </div>

        {printFormat === 'thermal' ? (
          <div className="bg-white rounded-lg shadow-sm border-2 border-black overflow-hidden print:border-0 print:shadow-none max-w-[280px] mx-auto">
            <div className="p-4 text-center">
              {companyLogo && <img src={companyLogo} alt="Logo" className="h-12 mx-auto mb-1 object-contain" />}
              <p className="font-bold text-lg border-b-2 border-black pb-2 mb-2">{companyName}</p>
              {companyAddress && <p className="text-xs">{companyAddress}</p>}
              {companyPhone && <p className="text-xs">Tel: {companyPhone}</p>}
              <p className="text-sm mt-2 border-b border-dashed border-gray-400 pb-2 font-bold">PAYMENT RECEIPT</p>
              <p className="font-mono text-sm mt-2">Invoice #{printData.invoice_number}</p>
              <p className="text-xs text-gray-500">{printData.payment_date}</p>
            </div>
            <div className="px-4 pb-4 text-sm">
              <div className="border-b border-dashed border-gray-300 pb-2 mb-2">
                <p><span className="font-semibold">Customer:</span> {printData.customer_name}</p>
                {printData.customer_phone && <p><span className="font-semibold">Phone:</span> {printData.customer_phone}</p>}
                <p><span className="font-semibold">Cashier:</span> {printData.cashier_name}</p>
              </div>

              {saleItems.length > 0 && (
                <div className="border-b border-dashed border-gray-300 pb-2 mb-2">
                  <p className="font-semibold text-xs mb-1">Invoice Items:</p>
                  {saleItems.map((item, idx) => (
                    <div key={idx} className="flex justify-between text-xs">
                      <span>{item.product_name} x{item.quantity}</span>
                      <span>{formatCurrency(item.total_price)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between font-bold text-xs border-t border-dashed border-gray-300 pt-1 mt-1">
                    <span>Invoice Total:</span>
                    <span>{formatCurrency(printData.total_amount)}</span>
                  </div>
                </div>
              )}

              <div className="space-y-1 border-b border-dashed border-gray-300 pb-2 mb-2">
                <div className="flex justify-between"><span>Payment:</span><span className="font-bold">{formatCurrency(printData.payment_amount)}</span></div>
                <div className="flex justify-between"><span>Method:</span><span className="capitalize">{printData.payment_method}</span></div>
                <div className="flex justify-between border-t border-dashed border-gray-300 pt-1 mt-1"><span>Total Paid:</span><span>{formatCurrency(printData.paid_amount)}</span></div>
                <div className="flex justify-between font-bold"><span>Remaining:</span><span>{formatCurrency(printData.remaining_amount)}</span></div>
                {printData.next_due_date && printData.remaining_amount > 0 && (
                  <div className="flex justify-between text-xs"><span>Next Due:</span><span>{new Date(printData.next_due_date).toLocaleDateString()}</span></div>
                )}
              </div>

              <p className="text-center text-xs mt-3 pt-2 border-t border-dashed border-gray-400">{receiptFooter}</p>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm border overflow-hidden print:border-0 print:shadow-none">
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 p-6 text-white">
              <div className="flex justify-between items-start">
                <div>
                  {companyLogo && <img src={companyLogo} alt="Logo" className="h-16 object-contain mb-2" />}
                  <h2 className="text-2xl font-bold">PAYMENT RECEIPT</h2>
                  <p className="text-indigo-200 mt-1">Invoice #{printData.invoice_number}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-lg">{companyName}</p>
                  {companyTaxNumber && <p className="text-indigo-200 text-sm">Tax #: {companyTaxNumber}</p>}
                  <p className="text-indigo-200 text-sm">{printData.payment_date}</p>
                </div>
              </div>
            </div>

            <div className="p-6">
              <div className="grid grid-cols-2 gap-6 mb-6 bg-slate-50 rounded-xl p-4">
                <div>
                  <p className="text-xs text-gray-500 uppercase font-semibold mb-2">Customer Details</p>
                  <p className="font-bold text-lg">{printData.customer_name}</p>
                  {printData.customer_phone && <p className="text-sm text-gray-600">Phone: {printData.customer_phone}</p>}
                  <p className="text-sm text-gray-500">Cashier: {printData.cashier_name}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-gray-500 uppercase font-semibold mb-2">Store Details</p>
                  <p className="font-bold text-lg">{printData.store_name}</p>
                  {printData.store_address && <p className="text-sm text-gray-600">{printData.store_address}</p>}
                  {printData.store_phone && <p className="text-sm text-gray-500">Tel: {printData.store_phone}</p>}
                </div>
              </div>

              {saleItems.length > 0 && (
                <div className="mb-6">
                  <h3 className="font-semibold text-gray-700 mb-3">Invoice Items</h3>
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500">Item</th>
                        <th className="px-4 py-2 text-center text-xs font-semibold text-gray-500">Qty</th>
                        <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500">Price</th>
                        <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {saleItems.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2">{item.product_name}</td>
                          <td className="px-4 py-2 text-center">{item.quantity}</td>
                          <td className="px-4 py-2 text-right">{formatCurrency(item.unit_price)}</td>
                          <td className="px-4 py-2 text-right font-semibold">{formatCurrency(item.total_price)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="flex justify-end mt-2">
                    <div className="bg-slate-100 rounded-lg px-4 py-2">
                      <span className="font-bold">Invoice Total: </span>
                      <span className="font-bold text-lg">{formatCurrency(printData.total_amount)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="bg-slate-50 rounded-xl p-5 space-y-3">
                <div className="flex justify-between text-emerald-700 font-bold text-lg border-t pt-3">
                  <span>This Payment</span>
                  <span>{formatCurrency(printData.payment_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Total Paid to Date</span>
                  <span className="font-semibold">{formatCurrency(printData.paid_amount)}</span>
                </div>
                <div className="flex justify-between border-t pt-3">
                  <span className="text-red-700 font-semibold">Remaining Balance</span>
                  <span className="font-bold text-red-700 text-lg">{formatCurrency(printData.remaining_amount)}</span>
                </div>
                {printData.remaining_amount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Monthly Installment</span>
                    <span className="font-medium">{formatCurrency(printData.installment_amount)}</span>
                  </div>
                )}
                {printData.next_due_date && printData.remaining_amount > 0 && (
                  <div className="flex justify-between bg-amber-50 border border-amber-200 rounded-lg p-3 -mx-1">
                    <span className="text-amber-800 font-semibold">Next Payment Due</span>
                    <span className="font-bold text-amber-800">{new Date(printData.next_due_date).toLocaleDateString()}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t">
                  <span className="text-gray-600">Payment Method</span>
                  <span className="font-medium capitalize">{printData.payment_method}</span>
                </div>
              </div>

              <p className="text-center text-sm text-gray-500 mt-6">{receiptFooter}</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <CreditCard className="w-8 h-8 text-primary-600" />
            Installment Plans
          </h1>
          <p className="text-gray-500 mt-1">Track and manage customer installment payments</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 uppercase font-semibold">Total Plans</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total}</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <p className="text-xs text-amber-600 uppercase font-semibold">Pending</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">{stats.pending}</p>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <p className="text-xs text-blue-600 uppercase font-semibold">Partial</p>
          <p className="text-2xl font-bold text-blue-700 mt-1">{stats.partial}</p>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-xs text-red-600 uppercase font-semibold">Overdue</p>
          <p className="text-2xl font-bold text-red-700 mt-1">{stats.overdue}</p>
        </div>
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
          <p className="text-xs text-orange-600 uppercase font-semibold">Due This Week</p>
          <p className="text-2xl font-bold text-orange-700 mt-1">{stats.dueSoon}</p>
        </div>
      </div>

      <div className="bg-white/60 backdrop-blur border border-slate-200/60 rounded-2xl p-4 flex flex-col sm:flex-row gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSearchMode('name')}
            className={`flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
              searchMode === 'name' 
                ? 'bg-primary-100 text-primary-700 border border-primary-300' 
                : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
            }`}
          >
            <User className="w-4 h-4" /> Name
          </button>
          <button
            onClick={() => setSearchMode('invoice')}
            className={`flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
              searchMode === 'invoice' 
                ? 'bg-primary-100 text-primary-700 border border-primary-300' 
                : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
            }`}
          >
            <FileText className="w-4 h-4" /> Invoice
          </button>
          <button
            onClick={() => setSearchMode('phone')}
            className={`flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
              searchMode === 'phone' 
                ? 'bg-primary-100 text-primary-700 border border-primary-300' 
                : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
            }`}
          >
            <Phone className="w-4 h-4" /> Phone
          </button>
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input type="text" 
            placeholder={
              searchMode === 'name' ? "Search by customer name..." :
              searchMode === 'invoice' ? "Search by invoice number..." :
              "Search by phone number..."
            }
            value={searchQuery}
            onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" />
        </div>
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}
          className="px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500">
          <option value="all">All Status</option>
          <option value="pending">Pending</option>
          <option value="partial">Partial</option>
          <option value="completed">Completed</option>
          <option value="overdue">Overdue</option>
        </select>
        <select value={dueFilter} onChange={e => { setDueFilter(e.target.value); setCurrentPage(1); }}
          className="px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500">
          <option value="all">All Due Dates</option>
          <option value="overdue">Overdue</option>
          <option value="due_soon">Due This Week</option>
          <option value="upcoming">Upcoming (30 days)</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" /></div>
        ) : installments.length === 0 ? (
          <div className="p-12 text-center">
            <CreditCard className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500">No installment plans found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Invoice / Customer</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Total</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Paid</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Remaining</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Monthly</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Progress</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Due Date</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {installments.map(inst => (
                  <tr key={inst.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <p className="font-semibold text-gray-900">{(inst as any).customers?.name || inst.customer_name || 'N/A'}</p>
                      <p className="text-xs text-gray-500 font-mono">{(inst as any).sales?.invoice_number || '-'}</p>
                      {(inst as any).customers?.phone && (
                        <p className="text-xs text-gray-400 flex items-center gap-1 mt-1">
                          <Phone className="w-3 h-3" /> {(inst as any).customers?.phone}
                        </p>
                      )}
                    </td>
                    <td className="px-6 py-4 font-semibold">{formatCurrency(inst.total_amount)}</td>
                    <td className="px-6 py-4 text-emerald-600 font-medium">{formatCurrency(inst.paid_amount)}</td>
                    <td className="px-6 py-4 text-red-600 font-medium">{formatCurrency(inst.remaining_amount)}</td>
                    <td className="px-6 py-4">{formatCurrency(inst.installment_amount)}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-primary-500 rounded-full" style={{ width: `${progressPercent(inst)}%` }}></div>
                        </div>
                        <span className="text-xs font-medium text-gray-600">{inst.months_paid}/{inst.number_of_months}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {inst.status === 'completed' ? (
                        <span className="text-gray-500">Fully Paid</span>
                      ) : inst.next_due_date ? (
                        <div>
                          <span className={isOverdue(inst) ? 'text-red-600 font-semibold' : ''}>
                            {getNextDueDate(inst)}
                          </span>
                          {getDaysUntilDue(inst) !== null && getDaysUntilDue(inst)! < 0 && (
                            <span className="ml-2 text-xs text-red-600 bg-red-100 px-1.5 py-0.5 rounded">
                              {Math.abs(getDaysUntilDue(inst)!)}d overdue
                            </span>
                          )}
                          {getDaysUntilDue(inst) !== null && getDaysUntilDue(inst)! >= 0 && getDaysUntilDue(inst)! <= 7 && inst.status !== 'completed' && (
                            <span className="ml-2 text-xs text-orange-600 bg-orange-100 px-1.5 py-0.5 rounded">
                              {getDaysUntilDue(inst)}d
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4">{getStatusBadge(inst.status)}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openDetail(inst)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="View & Pay">
                          <Eye className="w-4 h-4" />
                        </button>
                        {inst.status !== 'completed' && (
                          <button onClick={() => { openDetail(inst); setShowPaymentForm(true); }} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg" title="Record Payment">
                            <Banknote className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && totalPages > 1 && (
          <div className="px-6 py-4 border-t flex items-center justify-between">
            <p className="text-sm text-gray-600">Page {currentPage} of {totalPages}</p>
            <div className="flex gap-2">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40"><ChevronLeft className="w-5 h-5" /></button>
              <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40"><ChevronRight className="w-5 h-5" /></button>
            </div>
          </div>
        )}
      </div>

      {showDetailModal && selectedInstallment && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between p-6 border-b">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Installment Details</h2>
                <p className="text-sm text-gray-500">{(selectedInstallment as any).sales?.invoice_number || selectedInstallment.id.slice(0, 8)}</p>
              </div>
              <button onClick={() => setShowDetailModal(false)} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-gray-500">Total</p>
                  <p className="font-bold text-lg">{formatCurrency(selectedInstallment.total_amount)}</p>
                </div>
                <div className="bg-emerald-50 rounded-xl p-3">
                  <p className="text-xs text-emerald-600">Paid</p>
                  <p className="font-bold text-lg text-emerald-700">{formatCurrency(selectedInstallment.paid_amount)}</p>
                </div>
                <div className="bg-red-50 rounded-xl p-3">
                  <p className="text-xs text-red-600">Remaining</p>
                  <p className="font-bold text-lg text-red-700">{formatCurrency(selectedInstallment.remaining_amount)}</p>
                </div>
                <div className="bg-blue-50 rounded-xl p-3">
                  <p className="text-xs text-blue-600">Monthly</p>
                  <p className="font-bold text-lg text-blue-700">{formatCurrency(selectedInstallment.installment_amount)}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-gray-500">Customer:</span> <span className="font-medium">{(selectedInstallment as any).customers?.name || selectedInstallment.customer_name}</span></div>
                <div><span className="text-gray-500">Months:</span> <span className="font-medium">{selectedInstallment.months_paid} / {selectedInstallment.number_of_months}</span></div>
                <div><span className="text-gray-500">Start:</span> <span className="font-medium">{new Date(selectedInstallment.start_date).toLocaleDateString()}</span></div>
                <div><span className="text-gray-500">End:</span> <span className="font-medium">{new Date(selectedInstallment.end_date).toLocaleDateString()}</span></div>
                <div><span className="text-gray-500">Due Day:</span> <span className="font-medium">Day {selectedInstallment.due_day || 1} of each month</span></div>
                <div>
                  <span className="text-gray-500">Next Due:</span>
                  {selectedInstallment.status === 'completed' ? (
                    <span className="font-medium text-gray-500 ml-1">Fully Paid</span>
                  ) : (
                    <span className={`font-medium ml-1 ${isOverdue(selectedInstallment) ? 'text-red-600' : ''}`}>
                      {getNextDueDate(selectedInstallment)}
                      {getDaysUntilDue(selectedInstallment) !== null && getDaysUntilDue(selectedInstallment)! < 0 && (
                        <span className="ml-2 text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded">
                          {Math.abs(getDaysUntilDue(selectedInstallment)!)} days overdue
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-600">Payment Progress</span>
                  <span className="font-semibold">{progressPercent(selectedInstallment)}%</span>
                </div>
                <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-primary-500 to-emerald-500 rounded-full transition-all" style={{ width: `${progressPercent(selectedInstallment)}%` }}></div>
                </div>
              </div>

              {showPaymentForm && selectedInstallment.status !== 'completed' && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-emerald-800 flex items-center gap-2"><Banknote className="w-5 h-5" />Record Payment</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-gray-700">Amount (NAD)</label>
                      <input type="number" value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)}
                        placeholder={String(selectedInstallment.installment_amount)}
                        className="w-full px-3 py-2 border rounded-lg mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-700">Method</label>
                      <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg mt-1">
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                        <option value="transfer">Transfer</option>
                        {paymentMethods.filter(pm => !['cash', 'card', 'transfer'].includes(pm.name.toLowerCase())).map(pm => (
                          <option key={pm.id} value={pm.name.toLowerCase()}>{pm.name} ({pm.type === 'cash_like' ? 'Cash-Like' : 'Bank'})</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> Next Due Date
                    </label>
                    <input type="date" value={newNextDueDate} onChange={e => setNewNextDueDate(e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg mt-1" />
                    <p className="text-xs text-gray-500 mt-1">Set the next payment due date (auto-calculated, adjustable)</p>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700">Reference #</label>
                    <input type="text" value={paymentRef} onChange={e => setPaymentRef(e.target.value)}
                      placeholder="Receipt or reference number" className="w-full px-3 py-2 border rounded-lg mt-1" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700">Notes</label>
                    <input type="text" value={paymentNotes} onChange={e => setPaymentNotes(e.target.value)}
                      placeholder="Optional notes" className="w-full px-3 py-2 border rounded-lg mt-1" />
                  </div>
                  <div className="flex gap-2">
                    <button onClick={recordPayment} disabled={processing || !paymentAmount}
                      className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 text-white py-2 rounded-lg font-semibold hover:bg-emerald-700 disabled:opacity-50">
                      {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                      {processing ? 'Processing...' : 'Confirm Payment'}
                    </button>
                    <button onClick={() => setShowPaymentForm(false)} className="px-4 py-2 border rounded-lg hover:bg-slate-100">Cancel</button>
                  </div>
                </div>
              )}

              {!showPaymentForm && selectedInstallment.status !== 'completed' && (
                <button onClick={() => setShowPaymentForm(true)}
                  className="w-full flex items-center justify-center gap-2 bg-emerald-600 text-white py-3 rounded-xl font-semibold hover:bg-emerald-700">
                  <Banknote className="w-5 h-5" />
                  Record Payment
                </button>
              )}

              <div>
                <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-primary-600" />
                  Payment History
                </h3>
                {loadingPayments ? (
                  <div className="text-center py-4"><Loader2 className="w-6 h-6 animate-spin text-primary-600 mx-auto" /></div>
                ) : payments.length === 0 ? (
                  <p className="text-gray-500 text-center py-4">No payments recorded yet</p>
                ) : (
                  <div className="space-y-2">
                    {payments.map(p => (
                      <div key={p.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl">
                        <div>
                          <p className="font-medium text-gray-900">{formatCurrency(p.amount)}</p>
                          <p className="text-xs text-gray-500">
                            {new Date(p.payment_date).toLocaleDateString()} • {p.payment_method}
                            {p.received_by_name && ` • by ${p.received_by_name}`}
                          </p>
                          {p.reference_number && <p className="text-xs text-gray-400">Ref: {p.reference_number}</p>}
                        </div>
                        <CheckCircle className="w-5 h-5 text-emerald-500" />
                      </div>
                    ))}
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
