import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { installmentRepository } from '../db/repositories/InstallmentRepository';
import { useAuth } from '../context/AuthContext';
import { syncQueue } from '../db/sync/queue';
import { 
  CreditCard, DollarSign, Calendar, Search, Filter, Plus, 
  CheckCircle, XCircle, Clock, Eye, Edit2, Trash2, RefreshCw,
  Banknote, TrendingUp, TrendingDown, FileText, User, Building2,
  Phone, FileText as FileTextIcon, User as UserIcon
} from 'lucide-react';

interface PaymentRecord {
  id: string;
  collection_date: string;
  collection_type: 'sale' | 'installment' | 'down_payment';
  reference_id?: string;
  reference_number?: string;
  customer_id?: string;
  customer_name?: string;
  amount: number;
  payment_method: string;
  bank_name?: string;
  reference_number_extra?: string;
  store_id?: string;
  collected_by: string;
  collector_name?: string;
  status: string;
  notes?: string;
  created_at: string;
}

interface SaleInfo {
  id: string;
  invoice_number: string;
  customer_name: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_method: string;
  status: string;
  created_at: string;
}

interface InstallmentPayment {
  id: string;
  installment_id: string;
  payment_date: string;
  amount: number;
  payment_method: string;
  reference_number?: string;
  created_by: string;
  created_at: string;
  customer_name?: string;
}

export default function CollectionsPayments() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'all' | 'sales' | 'installments' | 'down_payments'>('all');
  
  // Search mode - for collecting payments from customers
  const [searchMode, setSearchMode] = useState<'name' | 'invoice' | 'phone'>('invoice');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterMethod, setFilterMethod] = useState('');
  const [filterStore, setFilterStore] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  
  // Data
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [salesPayments, setSalesPayments] = useState<SaleInfo[]>([]);
  const [installmentPayments, setInstallmentPayments] = useState<InstallmentPayment[]>([]);
  const [stores, setStores] = useState<{id: string; name_en: string}[]>([]);
  
  // Modal
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);
  
  // Quick collect mode - search and pay
  const [showQuickCollect, setShowQuickCollect] = useState(false);
  const [quickCollectResults, setQuickCollectResults] = useState<any[]>([]);
  const [loadingQuickCollect, setLoadingQuickCollect] = useState(false);
  const [selectedQuickSale, setSelectedQuickSale] = useState<any>(null);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [quickPaymentAmount, setQuickPaymentAmount] = useState('');
  const [quickPaymentMethod, setQuickPaymentMethod] = useState('cash');
  const [quickPaymentRef, setQuickPaymentRef] = useState('');
  const [quickPaymentNotes, setQuickPaymentNotes] = useState('');
  const [processingPayment, setProcessingPayment] = useState(false);
  
  // Payment type: 'down_payment' for new installment down payments, 'installment' for existing installment payments
  const [paymentType, setPaymentType] = useState<'down_payment' | 'installment'>('installment');
  
  // Set default dates to today
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    if (activeTab === 'all' || activeTab === 'sales') {
      setDateFrom(today);
      setDateTo(today);
    }
  }, [activeTab]);

  // Fetch stores
  useEffect(() => {
    const fetchStores = async () => {
      const data = await db.stores.filter(item => item.is_active === true).toArray() as any[];
      setStores(data.map(s => ({ id: s.id, name_en: s.name_en })));
    };
    fetchStores();
  }, []);

  // Fetch payments from sales (completed sales AND installment partial/down payments)
  const fetchFromSales = async () => {
    setLoading(true);
    try {
      // Include both completed (fully paid) and partial (down payment collected for installments)
      let data = await db.sales
        .filter((s: any) => !s.deleted_at && (s.status === 'completed' || s.status === 'partial'))
        .toArray() as any[];

      if (!isAdmin && userProfile?.store_id) {
        data = data.filter((s: any) => s.store_id === userProfile.store_id);
        if (!filterStore) setFilterStore(userProfile.store_id);
      }
      if (dateFrom) data = data.filter((s: any) => s.created_at >= dateFrom + 'T00:00:00');
      if (dateTo) data = data.filter((s: any) => s.created_at <= dateTo + 'T23:59:59');
      if (filterStore) data = data.filter((s: any) => s.store_id === filterStore);

      data.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      
      // Convert sales to payment format
      const mapped: PaymentRecord[] = (data || []).map((sale: any) => {
        // For installment sales with partial status, use down_payment; otherwise use paid_amount or total_amount
        const isPartialInstallment = sale.sale_type === 'installment' && sale.status === 'partial';
        const amount = isPartialInstallment 
          ? (sale.down_payment || 0) 
          : (sale.paid_amount || sale.total_amount || 0);
        
        return {
          id: sale.id,
          collection_date: new Date(sale.created_at).toISOString().split('T')[0],
          collection_type: (isPartialInstallment ? 'down_payment' : (sale.sale_type === 'installment' ? 'installment' : 'sale')) as 'sale' | 'installment' | 'down_payment',
          reference_id: sale.id,
          reference_number: sale.invoice_number,
          customer_id: sale.customer_id,
          customer_name: sale.customer_name,
          amount: amount,
          payment_method: sale.payment_method || 'cash',
          store_id: sale.store_id,
          collected_by: sale.created_by,
          status: sale.status === 'partial' ? 'verified' : 'verified',
          created_at: sale.created_at
        };
      });
      
      setPayments(mapped);
    } catch (err) {
      console.error('Error fetching sales:', err);
      setPayments([]);
    } finally {
      setLoading(false);
    }
  };

  // Fetch down payments from installment sales (pending status = needing down payment)
  const fetchDownPayments = async () => {
    try {
      let data = await db.sales
        .where('sale_type').equals('installment')
        .filter((s: any) => !s.deleted_at && s.status === 'partial') // Partial = down payment collected
        .toArray() as any[];

      if (!isAdmin && userProfile?.store_id) {
        data = data.filter((s: any) => s.store_id === userProfile.store_id);
        if (!filterStore) setFilterStore(userProfile.store_id);
      }
      if (dateFrom) data = data.filter((s: any) => s.created_at >= dateFrom + 'T00:00:00');
      if (dateTo) data = data.filter((s: any) => s.created_at <= dateTo + 'T23:59:59');
      if (filterStore) data = data.filter((s: any) => s.store_id === filterStore);

      data.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      
      // Convert down payments to payment format
      const mapped: PaymentRecord[] = (data || []).map((sale: any) => ({
        id: sale.id,
        collection_date: new Date(sale.created_at).toISOString().split('T')[0],
        collection_type: 'down_payment' as const,
        reference_id: sale.id,
        reference_number: sale.invoice_number,
        customer_id: sale.customer_id,
        customer_name: sale.customer_name,
        amount: sale.down_payment || 0,
        payment_method: sale.payment_method || 'cash',
        store_id: sale.store_id,
        collected_by: sale.created_by,
        status: 'verified',
        created_at: sale.created_at
      }));
      
      setPayments(mapped);
    } catch (err) {
      console.error('Error fetching down payments:', err);
      setPayments([]);
    }
  };

  // Fetch installment payments
  const fetchInstallmentPayments = async () => {
    try {
      let data = await db.installment_payments
        .filter((p: any) => !p.deleted_at)
        .toArray() as any[];

      if (dateFrom) data = data.filter((p: any) => p.payment_date >= dateFrom);
      if (dateTo) data = data.filter((p: any) => p.payment_date <= dateTo);

      data.sort((a: any, b: any) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());
      
      // Get installment details
      const installmentIds = (data || []).map((p: any) => p.installment_id).filter(Boolean);
      let installments: any[] = [];
      
      if (installmentIds.length > 0) {
        const instData = await db.installments
          .where('id')
          .anyOf(installmentIds)
          .toArray() as any[];
        installments = instData || [];
      }
      
      // Get sales for reference numbers
      const saleIds = installments.map((i: any) => i.sale_id).filter(Boolean);
      let sales: any[] = [];
      
      if (saleIds.length > 0) {
        const saleData = await db.sales
          .where('id')
          .anyOf(saleIds)
          .toArray() as any[];
        sales = saleData || [];
      }
      
      // Map installment payments
      const mapped = (data || []).map((ip: any) => {
        const inst = installments.find(i => i.id === ip.installment_id);
        const sale = inst ? sales.find((s: any) => s.id === inst.sale_id) : null;
        
        return {
          id: ip.id,
          installment_id: ip.installment_id,
          payment_date: ip.payment_date,
          amount: ip.amount,
          payment_method: ip.payment_method,
          reference_number: ip.reference_number || sale?.invoice_number,
          created_by: ip.created_by,
          created_at: ip.created_at,
          customer_name: sale?.customer_name || 'N/A'
        };
      });
      
      setInstallmentPayments(mapped);
      
      // Also map to generic PaymentRecord for totals and uniform display
      const mappedGeneric: PaymentRecord[] = mapped.map(ip => ({
        id: ip.id,
        collection_date: ip.payment_date,
        collection_type: 'installment',
        reference_id: ip.installment_id,
        reference_number: ip.reference_number,
        customer_name: ip.customer_name,
        amount: ip.amount,
        payment_method: ip.payment_method || 'cash',
        collected_by: ip.created_by,
        status: 'verified',
        created_at: ip.created_at
      }));
      setPayments(mappedGeneric);
    } catch (err) {
      console.error('Error fetching installment payments:', err);
      setInstallmentPayments([]);
      setPayments([]);
    }
  };

  const fetchAllPayments = async () => {
    setLoading(true);
    try {
      // 1. Fetch Sales (completed & partial down payments)
      let salesData = await db.sales
        .filter((s: any) => !s.deleted_at && (s.status === 'completed' || s.status === 'partial'))
        .toArray() as any[];

      // 2. Fetch Installment Payments
      let instPaymentsData = await db.installment_payments
        .filter((p: any) => !p.deleted_at)
        .toArray() as any[];

      if (dateFrom) {
        salesData = salesData.filter((s: any) => s.created_at >= dateFrom + 'T00:00:00');
        instPaymentsData = instPaymentsData.filter((p: any) => p.payment_date >= dateFrom);
      }
      if (dateTo) {
        salesData = salesData.filter((s: any) => s.created_at <= dateTo + 'T23:59:59');
        instPaymentsData = instPaymentsData.filter((p: any) => p.payment_date <= dateTo);
      }
      
      const salesMapped: PaymentRecord[] = salesData.map((sale: any) => {
        const isPartialInstallment = sale.sale_type === 'installment' && sale.status === 'partial';
        const amount = isPartialInstallment ? (sale.down_payment || 0) : (sale.paid_amount || sale.total_amount || 0);
        return {
          id: sale.id,
          collection_date: new Date(sale.created_at).toISOString().split('T')[0],
          collection_type: isPartialInstallment ? 'down_payment' : 'sale',
          reference_id: sale.id,
          reference_number: sale.invoice_number,
          customer_id: sale.customer_id,
          customer_name: sale.customer_name,
          amount: amount,
          payment_method: sale.payment_method || 'cash',
          store_id: sale.store_id,
          collected_by: sale.created_by,
          status: 'verified',
          created_at: sale.created_at
        };
      });

      const installmentIds = instPaymentsData.map((p: any) => p.installment_id).filter(Boolean);
      let installments: any[] = [];
      if (installmentIds.length > 0) installments = await db.installments.where('id').anyOf(installmentIds).toArray() as any[];
      const saleIds = installments.map((i: any) => i.sale_id).filter(Boolean);
      let refSales: any[] = [];
      if (saleIds.length > 0) refSales = await db.sales.where('id').anyOf(saleIds).toArray() as any[];

      const instMapped: PaymentRecord[] = instPaymentsData.map((ip: any) => {
        const inst = installments.find(i => i.id === ip.installment_id);
        const sale = inst ? refSales.find((s: any) => s.id === inst.sale_id) : null;
        return {
          id: ip.id,
          collection_date: ip.payment_date,
          collection_type: 'installment',
          reference_id: ip.installment_id,
          reference_number: ip.reference_number || sale?.invoice_number,
          customer_name: sale?.customer_name || 'N/A',
          amount: ip.amount,
          payment_method: ip.payment_method || 'cash',
          store_id: sale?.store_id,
          collected_by: ip.created_by,
          status: 'verified',
          created_at: ip.created_at
        };
      });

      let allData = [...salesMapped, ...instMapped];
      if (filterStore || (!isAdmin && userProfile?.store_id)) {
        const sid = filterStore || userProfile?.store_id;
        allData = allData.filter(d => d.store_id === sid);
      }
      allData.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setPayments(allData);
    } catch (err) {
      console.error(err);
      setPayments([]);
    } finally {
      setLoading(false);
    }
  };

  // Determine which data to fetch based on active tab
  useEffect(() => {
    if (activeTab === 'all') {
      fetchAllPayments();
    } else if (activeTab === 'sales') {
      fetchFromSales();
    } else if (activeTab === 'installments') {
      fetchInstallmentPayments();
    } else if (activeTab === 'down_payments') {
      fetchDownPayments();
    }
  }, [activeTab, dateFrom, dateTo, filterStore]);

  // Quick collect search - find unpaid/pending invoices (both installment and cash sales with remaining amounts)
  // Also can find pending installment sales that need down payment
  const searchForCollection = async () => {
    if (!searchQuery.trim()) return;
    setLoadingQuickCollect(true);
    setQuickCollectResults([]);
    
    try {
      const q = searchQuery.toLowerCase();
      
      const storeFilter = !isAdmin && userProfile?.store_id ? userProfile.store_id : null;

      if (searchMode === 'invoice') {
        // Search by invoice number
        let salesData = await db.sales
          .filter((s: any) => !s.deleted_at && s.invoice_number.toLowerCase().includes(q))
          .toArray() as any[];
        
        if (storeFilter) salesData = salesData.filter((s: any) => s.store_id === storeFilter);
        if (paymentType === 'down_payment') {
          salesData = salesData.filter((s: any) => s.sale_type === 'installment' && s.status === 'pending');
        } else {
          salesData = salesData.filter((s: any) => s.remaining_amount > 0 && s.status !== 'completed');
        }
        
        salesData.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        setQuickCollectResults(salesData.slice(0, 20));
        
      } else if (searchMode === 'phone') {
        // Search by phone number - find customers first, then their unpaid sales
        const customersData = await db.customers
          .filter((c: any) => !c.deleted_at && c.phone && c.phone.toLowerCase().includes(q))
          .limit(10)
          .toArray() as any[];
        
        if (customersData && customersData.length > 0) {
          const customerIds = customersData.map(c => c.id);
          
          let salesData = await db.sales
            .filter((s: any) => !s.deleted_at && customerIds.includes(s.customer_id))
            .toArray() as any[];
          
          if (storeFilter) salesData = salesData.filter((s: any) => s.store_id === storeFilter);
          if (paymentType === 'down_payment') {
            salesData = salesData.filter((s: any) => s.sale_type === 'installment' && s.status === 'pending');
          } else {
            salesData = salesData.filter((s: any) => s.remaining_amount > 0 && s.status !== 'completed');
          }
          
          salesData.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
          setQuickCollectResults(salesData.slice(0, 20));
        }
      } else if (searchMode === 'name') {
        // Search by customer name
        let salesData = await db.sales
          .filter((s: any) => !s.deleted_at && s.customer_name && s.customer_name.toLowerCase().includes(q))
          .toArray() as any[];
        
        if (storeFilter) salesData = salesData.filter((s: any) => s.store_id === storeFilter);
        if (paymentType === 'down_payment') {
          salesData = salesData.filter((s: any) => s.sale_type === 'installment' && s.status === 'pending');
        } else {
          salesData = salesData.filter((s: any) => s.remaining_amount > 0 && s.status !== 'completed');
        }
        
        salesData.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        setQuickCollectResults(salesData.slice(0, 20));
      }
    } catch (err) {
      console.error('Error searching for collection:', err);
    } finally {
      setLoadingQuickCollect(false);
    }
  };

  // Record quick payment
  const recordQuickPayment = async () => {
    if (!selectedQuickSale || !quickPaymentAmount) return;
    setProcessingPayment(true);
    
    try {
      const amount = parseFloat(quickPaymentAmount);
      const today = new Date().toISOString().split('T')[0];
      
      if (paymentType === 'down_payment') {
        // Handle DOWN PAYMENT for new installment sale
        // This is the initial payment to start an installment plan
        
        let installmentId: string | null = null;
        
        // Check if installment record already exists
        const existingInst = await db.installments
          .where('sale_id').equals(selectedQuickSale.id)
          .filter((i: any) => !i.deleted_at)
          .first() as any;
        
        if (existingInst) {
          installmentId = existingInst.id;
          await db.installments.update(installmentId, {
            paid_amount: amount,
            remaining_amount: selectedQuickSale.total_amount - amount,
            status: amount >= selectedQuickSale.total_amount ? 'completed' : 'partial',
            down_payment: amount,
            last_payment_date: today,
            months_paid: 1,
            sync_status: 'pending_update',
            updated_at: new Date().toISOString(),
          } as any);
          await syncQueue.enqueue('installments', 'UPDATE', installmentId, { paid_amount: amount, status: amount >= selectedQuickSale.total_amount ? 'completed' : 'partial' }, { id: installmentId });
        } else {
          // Create new installment record using repository
          const newInst = await installmentRepository.create({
            sale_id: selectedQuickSale.id,
            customer_id: selectedQuickSale.customer_id,
            customer_name: selectedQuickSale.customer_name,
            total_amount: selectedQuickSale.total_amount,
            paid_amount: amount,
            remaining_amount: selectedQuickSale.total_amount - amount,
            down_payment: amount,
            installment_amount: 0,
            number_of_months: 1,
            months_paid: 1,
            due_day: new Date().getDate(),
            start_date: today,
            end_date: new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString(),
            next_due_date: new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString(),
            last_payment_date: today,
            status: amount >= selectedQuickSale.total_amount ? 'completed' : 'partial',
            store_id: selectedQuickSale.store_id || null,
            created_by: userProfile?.id || null,
          } as any);
          installmentId = newInst.id;
        }
        
        // Record the down payment in installment_payments
        if (installmentId) {
          const paymentId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
          await db.installment_payments.add({
            id: paymentId,
            installment_id: installmentId,
            amount: amount,
            payment_method: quickPaymentMethod,
            payment_date: today,
            received_by: userProfile?.id || '',
            received_by_name: userProfile?.name || 'System',
            reference_number: quickPaymentRef || '',
            notes: `Down Payment: ${quickPaymentNotes || 'Initial payment for installment plan'}`,
            store_id: selectedQuickSale.store_id || null,
            sale_id: selectedQuickSale.id,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            deleted_at: null,
            sync_status: 'pending_create',
            device_id: '',
            branch_id: null,
            version: 1,
            last_synced_at: null,
          } as any);
          await syncQueue.enqueue('installment_payments', 'INSERT', paymentId, { installment_id: installmentId, amount });
        }
        
        // Update sale with down payment
        await db.sales.update(selectedQuickSale.id, {
          paid_amount: amount,
          remaining_amount: selectedQuickSale.total_amount - amount,
          down_payment: amount,
          status: 'partial',
        } as any);
        await syncQueue.enqueue('sales', 'UPDATE', selectedQuickSale.id, { paid_amount: amount, status: 'partial' }, { id: selectedQuickSale.id });
        
        alert('Down Payment recorded successfully! Installment plan started.');
      
      } else {
        // Handle INSTALLMENT PAYMENT for existing ongoing installments
        // Find the installment record for this sale
        const installmentData = await db.installments
          .where('sale_id').equals(selectedQuickSale.id)
          .filter((i: any) => !i.deleted_at)
          .first() as any;
        
        if (installmentData) {
          // Use the repository's recordPayment method
          await installmentRepository.recordPayment({
            installmentId: installmentData.id,
            amount: amount,
            paymentMethod: quickPaymentMethod,
            paymentDate: today,
            referenceNumber: quickPaymentRef || undefined,
            notes: quickPaymentNotes || undefined,
            storeId: selectedQuickSale.store_id || undefined,
            saleId: selectedQuickSale.id,
            receivedBy: userProfile?.id,
            receivedByName: userProfile?.name || 'System',
          });
        } else {
          // No installment record exists, just update the sale directly
          const newPaid = (selectedQuickSale.paid_amount || 0) + amount;
          const newRemaining = Math.max(0, selectedQuickSale.total_amount - newPaid);
          const newStatus = newRemaining <= 0 ? 'completed' : 'partial';
          
          await db.sales.update(selectedQuickSale.id, {
            paid_amount: newPaid,
            remaining_amount: newRemaining,
            status: newStatus,
            sync_status: 'pending_update',
          } as any);
          await syncQueue.enqueue('sales', 'UPDATE', selectedQuickSale.id, { paid_amount: newPaid, remaining_amount: newRemaining, status: newStatus }, { id: selectedQuickSale.id });
        }
        
        alert('Installment Payment recorded successfully!');
      }
      
      setShowPaymentForm(false);
      setSelectedQuickSale(null);
      setQuickPaymentAmount('');
      setQuickPaymentRef('');
      setQuickPaymentNotes('');
      setSearchQuery('');
      setQuickCollectResults([]);
      
    } catch (err: any) {
      console.error('Error recording payment:', err);
      alert('Failed to record payment: ' + err.message);
    } finally {
      setProcessingPayment(false);
    }
  };

  // Format currency
  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;
  
  // Format date
  const formatDate = (date: string) => date ? new Date(date).toLocaleDateString('en-US', { 
    year: 'numeric', 
    month: 'short', 
    day: 'numeric' 
  }) : '';

  // Format time
  const formatTime = (date: string) => date ? new Date(date).toLocaleTimeString('en-US', { 
    hour: '2-digit', 
    minute: '2-digit' 
  }) : '';

  // Calculate totals
  const calculateTotals = () => {
    return payments.reduce((acc, p) => ({
      total: acc.total + (p.amount || 0),
      cash: acc.cash + ((p.payment_method === 'cash') ? (p.amount || 0) : 0),
      card: acc.card + ((p.payment_method === 'card') ? (p.amount || 0) : 0),
      transfer: acc.transfer + ((p.payment_method === 'transfer') ? (p.amount || 0) : 0),
      verified: acc.verified + ((p.status === 'verified') ? (p.amount || 0) : 0),
      pending: acc.pending + ((p.status === 'pending') ? (p.amount || 0) : 0)
    }), { total: 0, cash: 0, card: 0, transfer: 0, verified: 0, pending: 0 });
  };

  const totals = calculateTotals();

  // Get status badge
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'verified': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-700">Verified</span>;
      case 'pending': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-700">Pending</span>;
      case 'discrepancy': return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700">Discrepancy</span>;
      default: return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">{status}</span>;
    }
  };

  // Get payment method icon
  const getMethodIcon = (method: string) => {
    switch (method) {
      case 'cash': return <Banknote className="w-4 h-4 text-green-600" />;
      case 'card': return <CreditCard className="w-4 h-4 text-blue-600" />;
      case 'transfer': return <TrendingUp className="w-4 h-4 text-purple-600" />;
      default: return <DollarSign className="w-4 h-4 text-gray-600" />;
    }
  };

  // View payment details
  const viewPaymentDetails = (payment: PaymentRecord) => {
    setSelectedPayment(payment);
    setShowDetailModal(true);
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <CreditCard className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Collections & Payments</h1>
            <p className="text-sm text-gray-500">Track all payments and collections</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              if (activeTab === 'all' || activeTab === 'sales') fetchFromSales();
              else if (activeTab === 'installments') fetchInstallmentPayments();
            }}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-emerald-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(totals.total)}</p>
          <p className="text-sm text-gray-500 mt-1">Total Collections</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center">
              <Banknote className="w-5 h-5 text-green-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(totals.cash)}</p>
          <p className="text-sm text-gray-500 mt-1">Cash</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <CreditCard className="w-5 h-5 text-blue-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(totals.card)}</p>
          <p className="text-sm text-gray-500 mt-1">Card</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-purple-100 rounded-xl flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-purple-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatCurrency(totals.transfer)}</p>
          <p className="text-sm text-gray-500 mt-1">Transfer</p>
        </div>
      </div>

      {/* Quick Collect Section */}
      <div className={`glass rounded-xl p-5 ${showQuickCollect ? 'ring-2 ring-primary-500' : ''}`}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary-100 rounded-xl flex items-center justify-center">
              <Banknote className="w-5 h-5 text-primary-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Quick Collect Payment</h2>
              <p className="text-sm text-gray-500">Collect down payments or installment payments by invoice, phone, or customer name</p>
            </div>
          </div>
          <button
            onClick={() => { setShowQuickCollect(!showQuickCollect); if (!showQuickCollect) setSearchQuery(''); setQuickCollectResults([]); }}
            className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
              showQuickCollect ? 'bg-primary-600 text-white' : 'bg-primary-50 text-primary-700 border border-primary-200'
            }`}
          >
            {showQuickCollect ? 'Close' : 'Open'}
          </button>
        </div>

        {showQuickCollect && (
          <div className="space-y-4">
            {/* Payment Type Selector */}
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <span className="text-sm font-medium text-gray-700">Payment Type:</span>
              <button
                onClick={() => { setPaymentType('down_payment'); setQuickCollectResults([]); }}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                  paymentType === 'down_payment' 
                    ? 'bg-violet-100 text-violet-700 border border-violet-300' 
                    : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
                }`}
              >
                <Banknote className="w-4 h-4" /> Down Payment
              </button>
              <button
                onClick={() => { setPaymentType('installment'); setQuickCollectResults([]); }}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                  paymentType === 'installment' 
                    ? 'bg-purple-100 text-purple-700 border border-purple-300' 
                    : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
                }`}
              >
                <CreditCard className="w-4 h-4" /> Installment Payment
              </button>
            </div>

            {/* Search Mode Selector */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => setSearchMode('invoice')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                  searchMode === 'invoice' 
                    ? 'bg-primary-100 text-primary-700 border border-primary-300' 
                    : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
                }`}
              >
                <FileTextIcon className="w-4 h-4" /> Invoice
              </button>
              <button
                onClick={() => setSearchMode('phone')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                  searchMode === 'phone' 
                    ? 'bg-primary-100 text-primary-700 border border-primary-300' 
                    : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
                }`}
              >
                <Phone className="w-4 h-4" /> Phone
              </button>
              <button
                onClick={() => setSearchMode('name')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                  searchMode === 'name' 
                    ? 'bg-primary-100 text-primary-700 border border-primary-300' 
                    : 'bg-white border border-slate-200 text-gray-600 hover:bg-slate-50'
                }`}
              >
                <UserIcon className="w-4 h-4" /> Name
              </button>
              <div className="relative flex-1 min-w-[250px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  placeholder={
                    searchMode === 'invoice' ? 'Enter invoice number...' :
                    searchMode === 'phone' ? 'Enter phone number...' :
                    'Enter customer name...'
                  }
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') searchForCollection(); }}
                  className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <button
                onClick={searchForCollection}
                disabled={loadingQuickCollect || !searchQuery.trim()}
                className="px-5 py-2.5 bg-primary-600 text-white rounded-xl font-medium hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {loadingQuickCollect ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                Search
              </button>
            </div>

            {/* Search Results */}
            {quickCollectResults.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Invoice</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Customer</th>
                      {paymentType === 'down_payment' ? (
                        <>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Total Amount</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Down Payment</th>
                          <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600">Action</th>
                        </>
                      ) : (
                        <>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Total</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Paid</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Remaining</th>
                          <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600">Action</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {quickCollectResults.map((sale) => (
                      <tr key={sale.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-medium text-gray-900">{sale.invoice_number}</span>
                            <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${sale.sale_type === 'installment' ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-700'}`}>
                              {sale.sale_type}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div>
                            <p className="font-medium text-gray-900">{sale.customer_name}</p>
                          </div>
                        </td>
                        {paymentType === 'down_payment' ? (
                          <>
                            <td className="px-4 py-3 text-right font-medium">{formatCurrency(sale.total_amount)}</td>
                            <td className="px-4 py-3 text-right text-violet-600 font-medium">{formatCurrency(sale.down_payment || 0)}</td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => { setSelectedQuickSale(sale); setQuickPaymentAmount(String(sale.down_payment || 0)); setShowPaymentForm(true); }}
                                className="px-3 py-1.5 bg-violet-600 text-white text-sm rounded-lg hover:bg-violet-700 font-medium"
                              >
                                Collect Down Pay
                              </button>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3 text-right font-medium">{formatCurrency(sale.total_amount)}</td>
                            <td className="px-4 py-3 text-right text-emerald-600">{formatCurrency(sale.paid_amount)}</td>
                            <td className="px-4 py-3 text-right text-red-600 font-medium">{formatCurrency(sale.remaining_amount)}</td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => { setSelectedQuickSale(sale); setQuickPaymentAmount(String(sale.remaining_amount)); setShowPaymentForm(true); }}
                                className="px-3 py-1.5 bg-emerald-600 text-white text-sm rounded-lg hover:bg-emerald-700 font-medium"
                              >
                                Pay Now
                              </button>
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {searchQuery && !loadingQuickCollect && quickCollectResults.length === 0 && (
              <div className="text-center py-8 text-gray-500">
                <FileTextIcon className="w-12 h-12 text-gray-300 mx-auto mb-2" />
                <p>No pending installment invoices found</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick Payment Modal */}
      {showPaymentForm && selectedQuickSale && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between p-6 border-b">
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {paymentType === 'down_payment' ? 'Record Down Payment' : 'Record Installment Payment'}
                </h2>
                <p className="text-sm text-gray-500">Invoice: {selectedQuickSale.invoice_number}</p>
              </div>
              <button
                onClick={() => { setShowPaymentForm(false); setSelectedQuickSale(null); }}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Payment Type Badge */}
              <div className={`p-3 rounded-lg text-center ${
                paymentType === 'down_payment' 
                  ? 'bg-violet-50 border border-violet-200' 
                  : 'bg-purple-50 border border-purple-200'
              }`}>
                <p className={`font-medium ${
                  paymentType === 'down_payment' 
                    ? 'text-violet-700' 
                    : 'text-purple-700'
                }`}>
                  {paymentType === 'down_payment' 
                    ? '💰 Down Payment - Start Installment Plan' 
                    : '💳 Installment Payment - Continue Paying'}
                </p>
              </div>

              {/* Customer Info */}
              <div className="bg-slate-50 rounded-xl p-4">
                <p className="text-sm text-gray-500">Customer</p>
                <p className="font-semibold text-gray-900">{selectedQuickSale.customer_name}</p>
                <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                  <div>
                    <p className="text-xs text-gray-500">Total</p>
                    <p className="font-bold text-gray-900">{formatCurrency(selectedQuickSale.total_amount)}</p>
                  </div>
                  {paymentType === 'down_payment' ? (
                    <>
                      <div>
                        <p className="text-xs text-gray-500">Down Payment</p>
                        <p className="font-bold text-violet-600">{formatCurrency(selectedQuickSale.down_payment || 0)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Remaining</p>
                        <p className="font-bold text-gray-900">{formatCurrency((selectedQuickSale.total_amount || 0) - (selectedQuickSale.down_payment || 0))}</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <p className="text-xs text-gray-500">Paid</p>
                        <p className="font-bold text-emerald-600">{formatCurrency(selectedQuickSale.paid_amount)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Remaining</p>
                        <p className="font-bold text-red-600">{formatCurrency(selectedQuickSale.remaining_amount)}</p>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Payment Amount */}
              <div>
                <label className="text-sm font-semibold text-gray-700">Payment Amount (NAD)</label>
                <input
                  type="number"
                  value={quickPaymentAmount}
                  onChange={e => setQuickPaymentAmount(e.target.value)}
                  placeholder={paymentType === 'down_payment' 
                    ? String(selectedQuickSale.down_payment || 0) 
                    : String(selectedQuickSale.remaining_amount)}
                  className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-lg font-semibold"
                />
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => setQuickPaymentAmount(paymentType === 'down_payment' 
                      ? String(selectedQuickSale.down_payment || 0) 
                      : String(selectedQuickSale.remaining_amount))}
                    className="text-xs px-3 py-1 bg-slate-100 text-gray-600 rounded-lg hover:bg-slate-200"
                  >
                    Full Amount
                  </button>
                  <button
                    onClick={() => setQuickPaymentAmount(
                      paymentType === 'down_payment' 
                        ? String(Math.ceil((selectedQuickSale.down_payment || 0) / 2))
                        : String(Math.ceil(selectedQuickSale.remaining_amount / 2))
                    )}
                    className="text-xs px-3 py-1 bg-slate-100 text-gray-600 rounded-lg hover:bg-slate-200"
                  >
                    Half
                  </button>
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="text-sm font-semibold text-gray-700">Payment Method</label>
                <select
                  value={quickPaymentMethod}
                  onChange={e => setQuickPaymentMethod(e.target.value)}
                  className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="transfer">Transfer</option>
                </select>
              </div>

              {/* Reference */}
              <div>
                <label className="text-sm font-semibold text-gray-700">Reference # (Optional)</label>
                <input
                  type="text"
                  value={quickPaymentRef}
                  onChange={e => setQuickPaymentRef(e.target.value)}
                  placeholder="Receipt or reference number"
                  className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="text-sm font-semibold text-gray-700">Notes (Optional)</label>
                <input
                  type="text"
                  value={quickPaymentNotes}
                  onChange={e => setQuickPaymentNotes(e.target.value)}
                  placeholder="Optional notes"
                  className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 pt-4">
                <button
                  onClick={recordQuickPayment}
                  disabled={processingPayment || !quickPaymentAmount}
                  className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 text-white py-3 rounded-xl font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {processingPayment ? (
                    <RefreshCw className="w-5 h-5 animate-spin" />
                  ) : (
                    <CheckCircle className="w-5 h-5" />
                  )}
                  {processingPayment ? 'Processing...' : 'Confirm Payment'}
                </button>
                <button
                  onClick={() => { setShowPaymentForm(false); setSelectedQuickSale(null); }}
                  className="px-6 py-3 border border-slate-200 text-gray-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="glass rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Date From */}
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-400" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          {/* Date To */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by invoice, customer..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          {/* Payment Method */}
          <select
            value={filterMethod}
            onChange={(e) => setFilterMethod(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
          >
            <option value="">All Methods</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="transfer">Transfer</option>
          </select>

          {/* Store */}
          <select
            value={filterStore}
            onChange={(e) => setFilterStore(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
          >
            <option value="">All Stores</option>
            {stores.map(store => (
              <option key={store.id} value={store.id}>{store.name_en}</option>
            ))}
          </select>

          {/* Status */}
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
          >
            <option value="">All Status</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending</option>
            <option value="discrepancy">Discrepancy</option>
          </select>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl">
        <div className="flex border-b border-slate-200 overflow-x-auto">
          <button
            onClick={() => setActiveTab('all')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'all'
                ? 'text-primary-600 border-b-2 border-primary-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            All Payments
          </button>
          <button
            onClick={() => setActiveTab('sales')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'sales'
                ? 'text-primary-600 border-b-2 border-primary-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Sales Payments
          </button>
          <button
            onClick={() => setActiveTab('down_payments')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'down_payments'
                ? 'text-violet-600 border-b-2 border-violet-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Banknote className="w-4 h-4" />
              Down Payments
            </div>
          </button>
          <button
            onClick={() => setActiveTab('installments')}
            className={`px-6 py-3 font-medium text-sm transition-colors whitespace-nowrap ${
              activeTab === 'installments'
                ? 'text-primary-600 border-b-2 border-primary-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4" />
              Installment Payments
            </div>
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {loading ? (
            <div className="p-12 text-center">
              <RefreshCw className="w-8 h-8 animate-spin text-primary-600 mx-auto" />
              <p className="mt-4 text-gray-500">Loading payments...</p>
            </div>
          ) : activeTab === 'installments' ? (
            // Installment Payments
            <div className="space-y-4">
              {installmentPayments.length === 0 ? (
                <div className="glass rounded-xl p-12 text-center">
                  <CreditCard className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <h3 className="text-lg font-semibold text-gray-900">No Installment Payments</h3>
                  <p className="text-gray-500">No installment payments found for the selected period</p>
                </div>
              ) : (
                <div className="glass rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Invoice</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Customer</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Amount</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Method</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Reference</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {installmentPayments.map((ip) => (
                          <tr key={ip.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 text-sm text-gray-600">
                              {formatDate(ip.payment_date)}
                            </td>
                            <td className="px-4 py-3 text-sm font-mono text-gray-900">
                              {ip.reference_number || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-900">
                              {ip.customer_name || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-sm text-right font-medium text-gray-900">
                              {formatCurrency(ip.amount)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                {getMethodIcon(ip.payment_method)}
                                <span className="text-sm text-gray-600 capitalize">{ip.payment_method}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-500">
                              {ip.reference_number || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            // Sales/All Payments
            <div className="space-y-4">
              {payments.length === 0 ? (
                <div className="glass rounded-xl p-12 text-center">
                  <CreditCard className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <h3 className="text-lg font-semibold text-gray-900">No Payments Found</h3>
                  <p className="text-gray-500">No payments found for the selected period</p>
                </div>
              ) : (
                <div className="glass rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Type</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Invoice #</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Customer</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Amount</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Method</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Collected By</th>
                          <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600">Status</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {payments.map((payment) => (
                          <tr key={payment.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 text-sm text-gray-600">
                              <div className="flex flex-col">
                                <span>{formatDate(payment.collection_date)}</span>
                                {payment.created_at && (
                                  <span className="text-xs text-gray-400">{formatTime(payment.created_at)}</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-700 capitalize">
                                {payment.collection_type}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-sm font-mono text-gray-900">
                              {payment.reference_number || '-'}
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-900">
                              {payment.customer_name || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-sm text-right font-medium text-gray-900">
                              {formatCurrency(payment.amount)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                {getMethodIcon(payment.payment_method)}
                                <span className="text-sm text-gray-600 capitalize">{payment.payment_method}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-600">
                              {payment.collector_name || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {getStatusBadge(payment.status)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                onClick={() => viewPaymentDetails(payment)}
                                className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"
                                title="View Details"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Payment Detail Modal */}
      {showDetailModal && selectedPayment && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between p-6 border-b">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Payment Details</h2>
                <p className="text-sm text-gray-500">{selectedPayment.reference_number || 'N/A'}</p>
              </div>
              <button
                onClick={() => setShowDetailModal(false)}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-gray-500">Date</p>
                  <p className="font-semibold">{formatDate(selectedPayment.collection_date)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Type</p>
                  <p className="font-semibold capitalize">{selectedPayment.collection_type}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Amount</p>
                  <p className="font-semibold text-green-600">{formatCurrency(selectedPayment.amount)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Payment Method</p>
                  <p className="font-semibold capitalize">{selectedPayment.payment_method}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Customer</p>
                  <p className="font-semibold">{selectedPayment.customer_name || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Collected By</p>
                  <p className="font-semibold">{selectedPayment.collector_name || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Status</p>
                  <div className="mt-1">{getStatusBadge(selectedPayment.status)}</div>
                </div>
              </div>

              {selectedPayment.notes && (
                <div>
                  <p className="text-xs text-gray-500">Notes</p>
                  <p className="text-sm text-gray-700">{selectedPayment.notes}</p>
                </div>
              )}
            </div>

            <div className="p-6 border-t flex justify-end">
              <button
                onClick={() => setShowDetailModal(false)}
                className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}