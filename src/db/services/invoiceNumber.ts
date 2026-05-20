import { db } from '../database';

interface InvoiceCounter {
  prefix: string;
  date: string;
  sequence: number;
}

const COUNTER_KEY = 'erp_invoice_counters';

function getCounters(): Record<string, InvoiceCounter> {
  try {
    return JSON.parse(localStorage.getItem(COUNTER_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveCounters(counters: Record<string, InvoiceCounter>) {
  try {
    localStorage.setItem(COUNTER_KEY, JSON.stringify(counters));
  } catch { /* noop */ }
}

async function getMaxSequenceFromDB(prefix: string, dateStr: string, saleType: 'cash' | 'installment', storeId?: string): Promise<number> {
  try {
    const prefixPattern = saleType === 'cash' ? `${prefix}-${dateStr}-` : `${prefix}-`;
    const matchingInvoices = await db.sales
      .filter((s: any) =>
        !s.deleted_at &&
        typeof s.invoice_number === 'string' &&
        s.invoice_number.startsWith(prefixPattern) &&
        (!storeId || s.store_id === storeId)
      )
      .toArray();

    if (matchingInvoices.length === 0) return 0;

    let maxSeq = 0;
    for (const inv of matchingInvoices) {
      const parts = inv.invoice_number.split('-');
      const seqStr = parts[parts.length - 1];
      const seq = parseInt(seqStr, 10);
      if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
    return maxSeq;
  } catch {
    return 0;
  }
}

export async function getNextInvoiceNumber(
  prefix: string,
  saleType: 'cash' | 'installment' = 'cash',
  preview: boolean = false,
  storeId?: string
): Promise<string> {
  const today = new Date();
  const counters = getCounters();

  if (saleType === 'cash') {
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    const dateStr = `${dd}${mm}${yyyy}`;
    const counterKey = `cash_${prefix}_${dateStr}${storeId ? `_${storeId}` : ''}`;

    let sequence = 1;
    const dbMaxSeq = await getMaxSequenceFromDB(prefix, dateStr, 'cash', storeId);
    const cached = counters[counterKey];
    const cachedSeq = (cached && cached.date === dateStr) ? cached.sequence : 0;
    sequence = Math.max(dbMaxSeq, cachedSeq) + 1;

    if (!preview) {
      counters[counterKey] = { prefix, date: dateStr, sequence };
      saveCounters(counters);
    }

    return `${prefix}-${dateStr}-${String(sequence).padStart(4, '0')}`;
  } else {
    const counterKey = `laybuy_${prefix}${storeId ? `_${storeId}` : ''}`;

    let sequence = 1;
    const dbMaxSeq = await getMaxSequenceFromDB(prefix, '', 'installment', storeId);
    const cached = counters[counterKey];
    const cachedSeq = cached ? cached.sequence : 0;
    sequence = Math.max(dbMaxSeq, cachedSeq) + 1;

    if (!preview) {
      counters[counterKey] = { prefix, date: '', sequence };
      saveCounters(counters);
    }

    return `${prefix}-${String(sequence).padStart(5, '0')}`;
  }
}

export async function getNextReceiveNumber(prefix: string): Promise<string> {
  const today = new Date();
  const dateStr = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  const counterKey = `receive_${prefix}_${dateStr}`;

  const counters = getCounters();
  const current = counters[counterKey];
  let sequence = 1;
  if (current && current.date === dateStr) {
    sequence = current.sequence + 1;
  }

  counters[counterKey] = { prefix, date: dateStr, sequence };
  saveCounters(counters);

  return `REC-${prefix}-${dateStr}-${String(sequence).padStart(4, '0')}`;
}

export async function getNextTransferNumber(): Promise<string> {
  const today = new Date();
  const dateStr = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  const counterKey = `transfer_${dateStr}`;

  const counters = getCounters();
  const current = counters[counterKey];
  let sequence = 1;
  if (current && current.date === dateStr) {
    sequence = current.sequence + 1;
  }

  counters[counterKey] = { prefix: 'TRF', date: dateStr, sequence };
  saveCounters(counters);

  return `TRF-${dateStr}-${String(sequence).padStart(4, '0')}`;
}

export async function getNextOrderRequestNumber(): Promise<string> {
  const today = new Date();
  const dateStr = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  const counterKey = `order_request_${dateStr}`;

  const counters = getCounters();
  const current = counters[counterKey];
  let sequence = 1;
  if (current && current.date === dateStr) {
    sequence = current.sequence + 1;
  }

  counters[counterKey] = { prefix: 'OR', date: dateStr, sequence };
  saveCounters(counters);

  return `OR-${dateStr}-${String(sequence).padStart(4, '0')}`;
}

export async function getNextAdjustmentNumber(): Promise<string> {
  const today = new Date();
  const dateStr = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  const counterKey = `adjustment_${dateStr}`;

  const counters = getCounters();
  const current = counters[counterKey];
  let sequence = 1;
  if (current && current.date === dateStr) {
    sequence = current.sequence + 1;
  }

  counters[counterKey] = { prefix: 'ADJ', date: dateStr, sequence };
  saveCounters(counters);

  return `ADJ-${dateStr}-${String(sequence).padStart(4, '0')}`;
}

export async function getNextCountSessionNumber(): Promise<string> {
  const today = new Date();
  const dateStr = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  const counterKey = `count_session_${dateStr}`;

  const counters = getCounters();
  const current = counters[counterKey];
  let sequence = 1;
  if (current && current.date === dateStr) {
    sequence = current.sequence + 1;
  }

  counters[counterKey] = { prefix: 'CS', date: dateStr, sequence };
  saveCounters(counters);

  return `CS-${dateStr}-${String(sequence).padStart(4, '0')}`;
}