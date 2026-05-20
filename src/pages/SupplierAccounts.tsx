import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import {
  Search, Loader2, AlertTriangle, DollarSign, FileText, CreditCard,
  X, Plus, Eye, Check, ArrowUpRight, ArrowDownRight, Calendar,
  TrendingUp, TrendingDown, Clock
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

interface SupplierAccount {
  id: string;
  supplier_id: string;
  supplier_name: string;
  supplier_email: string;
  supplier_phone: string;
  opening_balance: number;
  current_balance: number;
  total_purchases: number;
  total_paid: number;
  total_credit: number;
  credit_limit: number;
  total_orders: number;
  last_order_date: string;
}

interface Invoice {
  id: string;
  invoice_number: string;
  purchase_order_id?: string;
  order_number?: string;
  supplier_id: string;
  supplier_name?: string;
  invoice_date: string;
  due_date?: string;
  subtotal?: number;
  discount_amount?: number;
  total_amount: number;
  paid_amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid' | 'overdue' | 'cancelled';
}

interface Payment {
  id: string;
  payment_number: string;
  supplier_id: string;
  supplier_name: string;
  invoice_id: string;
  invoice_number: string;
  purchase_order_id: string;
  order_number: string;
  payment_date: string;
  amount: number;
  payment_method: 'cash' | 'bank_transfer' | 'cheque' | 'other';
  reference_number: string;
}

export default function SupplierAccounts() {
  const [accounts, setAccounts] = useState<SupplierAccount[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'accounts' | 'invoices' | 'payments'>('accounts');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierAccount | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'cash' | 'bank_transfer' | 'cheque' | 'other'>('cash');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paySupplierId, setPaySupplierId] = useState<string | null>(null);
  const [paySupplierName, setPaySupplierName] = useState<string>('');

  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  const fetchAccounts = async () => {
    try {
      setLoading(true);

      // Get all suppliers first
      const suppliersData = await db.suppliers.toArray();
      suppliersData.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      // Get all purchase orders to calculate account balances
      let ordersData = await db.purchase_orders.toArray();
      ordersData.sort((a, b) => new Date(b.order_date).getTime() - new Date(a.order_date).getTime());

      // Get all payments for calculating total_paid
      let paymentsData = await db.supplier_payments.toArray();
      paymentsData.sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

      // Calculate account balances per supplier
      const accountMap: Record<string, SupplierAccount> = {};

      suppliersData?.forEach(s => {
        accountMap[s.id] = {
          id: s.id,
          supplier_id: s.id,
          supplier_name: s.name,
          supplier_email: s.email || '',
          supplier_phone: s.phone || '',
          opening_balance: 0,
          current_balance: 0,
          total_purchases: 0,
          total_paid: 0,
          total_credit: 0,
          credit_limit: 0,
          total_orders: 0,
          last_order_date: ''
        };
      });

      // Calculate total_purchases and total_credit from purchase_orders
      ordersData?.forEach(order => {
        if (accountMap[order.supplier_id]) {
          const acc = accountMap[order.supplier_id];
          const orderTotal = order.total_amount || 0;
          const orderPaid = order.paid_amount || 0;

          acc.total_purchases += orderTotal;
          acc.total_credit += orderTotal - orderPaid;
          acc.total_orders += 1;
          if (!acc.last_order_date || order.order_date > acc.last_order_date) {
            acc.last_order_date = order.order_date;
          }
        }
      });

      // Calculate total_paid from supplier_payments (source of truth for payments)
      paymentsData?.forEach(payment => {
        if (accountMap[payment.supplier_id]) {
          const acc = accountMap[payment.supplier_id];
          acc.total_paid += payment.amount || 0;
        }
      });

      setAccounts(Object.values(accountMap));
    } catch (err) {
      console.error('Error fetching accounts:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchInvoices = async () => {
    try {
      // First get all purchase orders
      let data = await db.purchase_orders.toArray();
      data.sort((a, b) => new Date(b.order_date).getTime() - new Date(a.order_date).getTime());
      data = data.slice(0, 100);

      // Get suppliers to map names
      const supplierIds = [...new Set(data?.map(po => po.supplier_id) || [])];
      const suppliers = await db.suppliers.where('id').anyOf(supplierIds).toArray();

      const supplierMap: Record<string, string> = {};
      suppliers?.forEach(s => { supplierMap[s.id] = s.name; });

      // Map purchase_orders to Invoice interface
      const mappedInvoices = data?.map(po => ({
        id: po.id,
        invoice_number: po.order_number,
        purchase_order_id: po.id,
        order_number: po.order_number,
        supplier_id: po.supplier_id,
        supplier_name: supplierMap[po.supplier_id] || po.supplier_name || 'Unknown',
        invoice_date: po.order_date,
        due_date: po.expected_date,
        subtotal: po.subtotal,
        discount_amount: po.discount_amount,
        total_amount: po.total_amount,
        paid_amount: po.paid_amount,
        payment_status: po.payment_status
      })) || [];

      setInvoices(mappedInvoices);
    } catch (err) {
      console.error('Error fetching invoices:', err);
      setInvoices([]);
    }
  };

  const fetchPayments = async () => {
    try {
      let data = await db.supplier_payments.toArray();
      data.sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());
      data = data.slice(0, 100);

      // Get supplier names
      const supplierIds = [...new Set(data?.map(p => p.supplier_id) || [])];
      const suppliers = await db.suppliers.where('id').anyOf(supplierIds).toArray();

      const supplierMap: Record<string, string> = {};
      suppliers?.forEach(s => { supplierMap[s.id] = s.name; });

      setPayments(data?.map(p => ({
        ...p,
        supplier_name: supplierMap[p.supplier_id] || 'Unknown'
      })) || []);
    } catch (err) {
      console.error('Error fetching payments:', err);
    }
  };

  useEffect(() => {
    fetchAccounts();
    fetchInvoices();
    fetchPayments();
  }, []);

  const recordPayment = async () => {
    const supplierId = selectedSupplier?.supplier_id || paySupplierId;
    if (!supplierId || payAmount <= 0) {
      alert('Please enter a valid payment amount');
      return;
    }

    try {
      const paymentNumber = `SP-${Date.now()}`;

      // First, insert the payment
      await dbAdd('supplier_payments', {
        payment_number: paymentNumber,
        supplier_id: supplierId,
        payment_date: new Date().toISOString().split('T')[0],
        amount: payAmount,
        payment_method: payMethod,
        reference_number: payReference,
        notes: payNotes
      });

      // If paying from an invoice, update the purchase_order
      if (paySupplierId) {
        // Get the purchase order(s) for this supplier that are unpaid/partial
        let orders = await db.purchase_orders.toArray();
        orders = orders
          .filter(po => po.supplier_id === supplierId && ['unpaid', 'partial', 'overdue'].includes(po.payment_status))
          .sort((a, b) => new Date(a.order_date).getTime() - new Date(b.order_date).getTime())
          .slice(0, 10);

        if (orders && orders.length > 0) {
          let remainingPayment = payAmount;

          // Pay off orders starting from oldest
          for (const order of orders) {
            if (remainingPayment <= 0) break;

            const orderTotal = order.total_amount || 0;
            const orderPaid = order.paid_amount || 0;
            const orderDue = orderTotal - orderPaid;

            if (remainingPayment >= orderDue) {
              // Full payment for this order
              await dbUpdate('purchase_orders', order.id, {
                paid_amount: orderTotal,
                payment_status: 'paid'
              });
              remainingPayment -= orderDue;
            } else {
              // Partial payment
              await dbUpdate('purchase_orders', order.id, {
                paid_amount: orderPaid + remainingPayment,
                payment_status: 'partial'
              });
              remainingPayment = 0;
            }
          }
        }
      }

      alert('Payment recorded successfully!');
      setShowPayModal(false);
      setSelectedSupplier(null);
      setPaySupplierId(null);
      setPaySupplierName('');
      setPayAmount(0);
      setPayMethod('cash');
      setPayReference('');
      setPayNotes('');

      fetchAccounts();
      fetchPayments();
      fetchInvoices();
    } catch (err) {
      console.error('Error recording payment:', err);
      alert('Failed to record payment');
    }
  };

  const filteredAccounts = accounts.filter(a =>
    a.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredInvoices = invoices.filter(inv =>
    (inv.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase()) || !searchTerm) ||
    inv.invoice_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    inv.order_number?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredPayments = payments.filter(pay =>
    pay.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    pay.payment_number?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalOutstanding = accounts.reduce((sum, a) => sum + (a.total_credit || 0), 0);
  const totalPaid = accounts.reduce((sum, a) => sum + (a.total_paid || 0), 0);
  const overdueInvoices = invoices.filter(i => i.payment_status === 'overdue').length;

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <Loader2 className="w-12 h-12 animate-spin text-indigo-600" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <CreditCard className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Supplier Accounts</h1>
            <p className="text-sm text-gray-500">Track supplier invoices and payments</p>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(totalOutstanding)}</p>
          <p className="text-sm text-slate-500">Total Outstanding</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <Check className="w-5 h-5 text-blue-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(totalPaid)}</p>
          <p className="text-sm text-slate-500">Total Paid</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{overdueInvoices}</p>
          <p className="text-sm text-slate-500">Overdue Invoices</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <FileText className="w-5 h-5 text-indigo-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{invoices.length}</p>
          <p className="text-sm text-slate-500">Total Invoices</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        {[
          { id: 'accounts', label: 'Supplier Accounts', icon: CreditCard },
          { id: 'invoices', label: 'Invoices', icon: FileText },
          { id: 'payments', label: 'Payments', icon: DollarSign }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
              activeTab === tab.id
                ? 'bg-primary-600 text-white'
                : 'bg-white text-gray-600 hover:bg-slate-100'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-gray-500" />
            <input
              type="text"
              placeholder={`Search ${activeTab}...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1 px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
            />
          </div>
          {activeTab === 'invoices' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
            >
              <option value="all">All Status</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
            </select>
          )}
        </div>
      </div>

      {/* Accounts Tab */}
      {activeTab === 'accounts' && (
        <div className="glass rounded-2xl border border-slate-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Supplier</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Total Purchases</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Total Paid</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Outstanding</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Credit Limit</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      No supplier accounts found
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((account) => (
                    <tr key={account.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <p className="font-medium text-gray-900">{account.supplier_name}</p>
                        <p className="text-xs text-slate-500">{account.total_orders} orders</p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <p className="font-medium text-gray-900">{formatCurrency(account.total_purchases)}</p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <p className="font-medium text-emerald-600">{formatCurrency(account.total_paid)}</p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <p className={`font-semibold ${(account.total_credit || 0) > 0 ? 'text-amber-600' : 'text-gray-400'}`}>
                          {formatCurrency(account.total_credit || 0)}
                        </p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <p className="text-gray-500">{formatCurrency(account.credit_limit || 0)}</p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            onClick={() => {
                              setSelectedSupplier(account);
                              setPaySupplierId(null);
                              setPaySupplierName('');
                              setPayAmount(account.total_credit || 0);
                              setShowPayModal(true);
                            }}
                            disabled={(account.total_credit || 0) <= 0}
                            className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-sm hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <DollarSign className="w-3 h-3" />
                            Pay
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
      )}

      {/* Invoices Tab */}
      {activeTab === 'invoices' && (
        <div className="glass rounded-2xl border border-slate-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Invoice #</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Supplier</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Date</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Total</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Paid</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Status</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                      No invoices found
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((invoice) => (
                    <tr key={invoice.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <p className="font-mono font-medium text-gray-900">{invoice.invoice_number}</p>
                        {invoice.order_number && (
                          <p className="text-xs text-slate-500">Order: {invoice.order_number}</p>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-medium text-gray-900">{invoice.supplier_name || 'Unknown'}</p>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {new Date(invoice.invoice_date).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <p className="font-semibold">{formatCurrency(invoice.total_amount)}</p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <p className="text-emerald-600">{formatCurrency(invoice.paid_amount)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded text-xs font-medium ${
                          invoice.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-800' :
                          invoice.payment_status === 'partial' ? 'bg-amber-100 text-amber-800' :
                          invoice.payment_status === 'overdue' ? 'bg-red-100 text-red-800' :
                          'bg-slate-100 text-slate-800'
                        }`}>
                          {invoice.payment_status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => {
                            setSelectedInvoice(invoice);
                            setShowInvoiceModal(true);
                          }}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payments Tab */}
      {activeTab === 'payments' && (
        <div className="glass rounded-2xl border border-slate-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Payment #</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Supplier</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Invoice</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Date</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Amount</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Method</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      No payments found
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((payment) => (
                    <tr key={payment.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <p className="font-mono font-medium text-gray-900">{payment.payment_number}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-medium text-gray-900">{payment.supplier_name}</p>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {payment.invoice_number || payment.order_number || '-'}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {new Date(payment.payment_date).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <p className="font-semibold text-emerald-600">{formatCurrency(payment.amount)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2 py-1 rounded text-xs font-medium bg-blue-100 text-blue-800 capitalize">
                          {payment.payment_method.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-xl m-4">
            <div className="border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">Record Payment</h2>
              <button onClick={() => { setShowPayModal(false); setSelectedSupplier(null); setPaySupplierId(null); setPaySupplierName(''); }} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="glass rounded-lg p-4">
                <p className="font-medium text-gray-900">{selectedSupplier?.supplier_name || paySupplierName}</p>
                <p className="text-sm text-amber-600">
                  Outstanding: {formatCurrency(selectedSupplier?.total_credit || payAmount)}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Payment Amount *</label>
                <input
                  type="number"
                  min="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as any)}
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Reference Number</label>
                <input
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  placeholder="Cheque number, transfer reference, etc."
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
                <textarea
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  rows={2}
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  placeholder="Additional notes..."
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  onClick={() => { setShowPayModal(false); setSelectedSupplier(null); }}
                  className="flex-1 py-2 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={recordPayment}
                  className="flex-1 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                >
                  Record Payment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Detail Modal */}
      {showInvoiceModal && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-xl m-4">
            <div className="border-b px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">Invoice Details</h2>
              <button onClick={() => { setShowInvoiceModal(false); setSelectedInvoice(null); }} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-mono font-semibold text-lg">{selectedInvoice.invoice_number}</p>
                  <p className="text-sm text-gray-500">Order: {selectedInvoice.order_number}</p>
                </div>
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                  selectedInvoice.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-800' :
                  selectedInvoice.payment_status === 'partial' ? 'bg-amber-100 text-amber-800' :
                  selectedInvoice.payment_status === 'overdue' ? 'bg-red-100 text-red-800' :
                  'bg-slate-100 text-slate-800'
                }`}>
                  {selectedInvoice.payment_status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-gray-500">Supplier</p>
                  <p className="font-medium">{selectedInvoice.supplier_name}</p>
                </div>
                <div>
                  <p className="text-gray-500">Invoice Date</p>
                  <p className="font-medium">{new Date(selectedInvoice.invoice_date).toLocaleDateString()}</p>
                </div>
                {selectedInvoice.due_date && (
                  <div>
                    <p className="text-gray-500">Due Date</p>
                    <p className="font-medium">{new Date(selectedInvoice.due_date).toLocaleDateString()}</p>
                  </div>
                )}
              </div>

              <div className="border-t pt-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Subtotal</span>
                  <span>{formatCurrency(selectedInvoice.subtotal || 0)}</span>
                </div>
                {selectedInvoice.discount_amount && selectedInvoice.discount_amount > 0 && (
                  <div className="flex justify-between text-sm text-emerald-600">
                    <span>Discount</span>
                    <span>-{formatCurrency(selectedInvoice.discount_amount || 0)}</span>
                  </div>
                )}
                <div className="flex justify-between font-semibold text-lg border-t pt-2">
                  <span>Total</span>
                  <span>{formatCurrency(selectedInvoice.total_amount)}</span>
                </div>
                <div className="flex justify-between text-sm text-emerald-600">
                  <span>Paid</span>
                  <span>{formatCurrency(selectedInvoice.paid_amount)}</span>
                </div>
                <div className="flex justify-between font-semibold text-amber-600">
                  <span>Balance Due</span>
                  <span>{formatCurrency(selectedInvoice.total_amount - selectedInvoice.paid_amount)}</span>
                </div>
              </div>

              {selectedInvoice.payment_status !== 'paid' && (
                <div className="flex gap-3 pt-4">
                  <button
                    onClick={() => {
                      setShowInvoiceModal(false);
                      setPaySupplierId(selectedInvoice.supplier_id);
                      setPaySupplierName(selectedInvoice.supplier_name || '');
                      setPayAmount(selectedInvoice.total_amount - selectedInvoice.paid_amount);
                      setShowPayModal(true);
                    }}
                    className="flex-1 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                  >
                    Pay Now
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}