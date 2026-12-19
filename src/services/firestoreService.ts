import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AccountType,
  BankAccount,
  BankImportLog,
  CategorizationRule,
  CompanyProfile,
  ConnectionStatus,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  InvoiceType,
  RecurrenceType,
  RuleMatchType,
  TaxRegime,
  Transaction,
  TransactionSource,
  TransactionStatus,
  TransactionType,
} from '../types/accounting';
import { addDaysIso, generateAccessKey, sanitizeId, todayIso } from '../utils/formatters';

function userPath(uid: string, col: string) {
  return `users/${uid}/${col}`;
}

// 1. Company Profile
export async function saveCompanyProfile(
  uid: string,
  existing: CompanyProfile | null,
  input: {
    razaoSocial: string;
    nomeFantasia?: string;
    cnpj?: string;
    inscricaoMunicipal?: string;
    inscricaoEstadual?: string;
    regimeTributario: TaxRegime;
    aliquotaSimples: number;
    emailFiscal?: string;
    telefone?: string;
    endereco?: string;
    cidadeUf?: string;
    invoicePrefix?: string;
    nextInvoiceNumber: number;
    alertDaysBefore: number;
    notifyOverdue: boolean;
    demoSeeded?: boolean;
  }
): Promise<void> {
  const path = `${userPath(uid, 'profile')}/company`;
  const ref = doc(db, 'users', uid, 'profile', 'company');

  const basePayload = {
    razaoSocial: input.razaoSocial.trim().slice(0, 160),
    nomeFantasia: (input.nomeFantasia || '').trim().slice(0, 120),
    cnpj: (input.cnpj || '').replace(/[^0-9./-]/g, '').slice(0, 20),
    inscricaoMunicipal: (input.inscricaoMunicipal || '').trim().slice(0, 40),
    inscricaoEstadual: (input.inscricaoEstadual || '').trim().slice(0, 40),
    regimeTributario: input.regimeTributario,
    aliquotaSimples: Math.max(0, Math.min(40, Number(input.aliquotaSimples) || 0)),
    emailFiscal: (input.emailFiscal || '').trim().slice(0, 160),
    telefone: (input.telefone || '').trim().slice(0, 30),
    endereco: (input.endereco || '').trim().slice(0, 240),
    cidadeUf: (input.cidadeUf || '').trim().slice(0, 80),
    invoicePrefix: (input.invoicePrefix || 'NFS').trim().slice(0, 16),
    nextInvoiceNumber: Math.max(1, Math.floor(Number(input.nextInvoiceNumber) || 1)),
    alertDaysBefore: Math.max(0, Math.min(90, Math.floor(Number(input.alertDaysBefore) || 5))),
    notifyOverdue: Boolean(input.notifyOverdue),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existing) {
      await updateDoc(ref, {
        ...basePayload,
        ...(typeof input.demoSeeded === 'boolean' ? { demoSeeded: input.demoSeeded } : {}),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...basePayload,
        demoSeeded: Boolean(input.demoSeeded),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function incrementInvoiceSequence(
  uid: string,
  nextNumber: number,
  hasExistingProfile: boolean
): Promise<void> {
  const path = `${userPath(uid, 'profile')}/company`;
  const ref = doc(db, 'users', uid, 'profile', 'company');
  try {
    if (hasExistingProfile) {
      await updateDoc(ref, {
        nextInvoiceNumber: Math.max(1, Math.floor(nextNumber)),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        razaoSocial: 'Minha Empresa',
        nomeFantasia: '',
        cnpj: '',
        inscricaoMunicipal: '',
        inscricaoEstadual: '',
        regimeTributario: 'simples_nacional',
        aliquotaSimples: 6.5,
        emailFiscal: '',
        telefone: '',
        endereco: '',
        cidadeUf: '',
        invoicePrefix: 'NFS',
        nextInvoiceNumber: Math.max(1, Math.floor(nextNumber)),
        alertDaysBefore: 7,
        notifyOverdue: true,
        demoSeeded: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      hasExistingProfile ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

// 2. Bank Accounts
export async function createBankAccount(
  uid: string,
  input: {
    name: string;
    bankName: string;
    bankCode?: string;
    agency?: string;
    accountNumber?: string;
    accountType: AccountType;
    initialBalance: number;
    connectionStatus: ConnectionStatus;
    color?: string;
  }
): Promise<string> {
  const id = sanitizeId('bank');
  const path = `${userPath(uid, 'bankAccounts')}/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'bankAccounts', id), {
      ownerId: uid,
      name: input.name.trim().slice(0, 80),
      bankName: input.bankName.trim().slice(0, 80),
      bankCode: (input.bankCode || '').trim().slice(0, 10),
      agency: (input.agency || '').trim().slice(0, 20),
      accountNumber: (input.accountNumber || '').trim().slice(0, 30),
      accountType: input.accountType,
      initialBalance: Number(input.initialBalance) || 0,
      connectionStatus: input.connectionStatus,
      lastSyncAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      color: (input.color || '#0F766E').slice(0, 16),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBankAccount(
  uid: string,
  accountId: string,
  updates: Partial<{
    name: string;
    bankName: string;
    bankCode: string;
    agency: string;
    accountNumber: string;
    accountType: AccountType;
    initialBalance: number;
    connectionStatus: ConnectionStatus;
    lastSyncAt: string;
    color: string;
  }>
): Promise<void> {
  const path = `${userPath(uid, 'bankAccounts')}/${accountId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'bankAccounts', accountId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBankAccount(uid: string, accountId: string): Promise<void> {
  const path = `${userPath(uid, 'bankAccounts')}/${accountId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'bankAccounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 3. Transactions
export async function createTransaction(
  uid: string,
  input: {
    type: TransactionType;
    description: string;
    counterparty?: string;
    category: string;
    costCenter?: string;
    amount: number;
    dueDate: string;
    paymentDate?: string;
    status: TransactionStatus;
    bankAccountId?: string;
    invoiceId?: string;
    recurrence: RecurrenceType;
    reconciled: boolean;
    source: TransactionSource;
    externalRef?: string;
    notes?: string;
  }
): Promise<string> {
  const id = sanitizeId('tx');
  const path = `${userPath(uid, 'transactions')}/${id}`;
  const cleanAmount = Math.round(Math.abs(Number(input.amount)) * 100) / 100;
  try {
    await setDoc(doc(db, 'users', uid, 'transactions', id), {
      ownerId: uid,
      type: input.type,
      description: input.description.trim().slice(0, 160),
      counterparty: (input.counterparty || '').trim().slice(0, 120),
      category: input.category.trim().slice(0, 60),
      costCenter: (input.costCenter || 'Geral').trim().slice(0, 60),
      amount: cleanAmount,
      dueDate: input.dueDate.slice(0, 10),
      paymentDate: (input.paymentDate || '').slice(0, 10),
      status: input.status,
      bankAccountId: (input.bankAccountId || '').slice(0, 128),
      invoiceId: (input.invoiceId || '').slice(0, 128),
      recurrence: input.recurrence,
      reconciled: Boolean(input.reconciled),
      source: input.source,
      externalRef: (input.externalRef || '').slice(0, 100),
      notes: (input.notes || '').trim().slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  uid: string,
  transactionId: string,
  input: {
    type: TransactionType;
    description: string;
    counterparty?: string;
    category: string;
    costCenter?: string;
    amount: number;
    dueDate: string;
    paymentDate?: string;
    status: TransactionStatus;
    bankAccountId?: string;
    invoiceId?: string;
    recurrence: RecurrenceType;
    reconciled: boolean;
    notes?: string;
  }
): Promise<void> {
  const path = `${userPath(uid, 'transactions')}/${transactionId}`;
  const cleanAmount = Math.round(Math.abs(Number(input.amount)) * 100) / 100;
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', transactionId), {
      type: input.type,
      description: input.description.trim().slice(0, 160),
      counterparty: (input.counterparty || '').trim().slice(0, 120),
      category: input.category.trim().slice(0, 60),
      costCenter: (input.costCenter || 'Geral').trim().slice(0, 60),
      amount: cleanAmount,
      dueDate: input.dueDate.slice(0, 10),
      paymentDate: (input.paymentDate || '').slice(0, 10),
      status: input.status,
      bankAccountId: (input.bankAccountId || '').slice(0, 128),
      invoiceId: (input.invoiceId || '').slice(0, 128),
      recurrence: input.recurrence,
      reconciled: Boolean(input.reconciled),
      notes: (input.notes || '').trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function settleTransaction(
  uid: string,
  tx: Transaction,
  settle: boolean,
  bankAccountId?: string
): Promise<void> {
  const path = `${userPath(uid, 'transactions')}/${tx.id}`;
  const nextStatus: TransactionStatus = settle
    ? tx.type === 'income'
      ? 'received'
      : 'paid'
    : tx.dueDate < todayIso()
      ? 'overdue'
      : 'pending';
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', tx.id), {
      status: nextStatus,
      paymentDate: settle ? todayIso() : '',
      reconciled: settle ? tx.reconciled : false,
      bankAccountId: bankAccountId ?? tx.bankAccountId ?? '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rescheduleTransaction(
  uid: string,
  transactionId: string,
  newDueDate: string
): Promise<void> {
  const path = `${userPath(uid, 'transactions')}/${transactionId}`;
  const nextStatus: TransactionStatus = newDueDate < todayIso() ? 'overdue' : 'pending';
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', transactionId), {
      dueDate: newDueDate.slice(0, 10),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reconcileTransaction(
  uid: string,
  transactionId: string,
  bankAccountId: string,
  category: string,
  externalRef?: string
): Promise<void> {
  const path = `${userPath(uid, 'transactions')}/${transactionId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', transactionId), {
      reconciled: true,
      bankAccountId: bankAccountId.slice(0, 128),
      category: category.slice(0, 60),
      ...(externalRef ? { externalRef: externalRef.slice(0, 100) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(
  uid: string,
  transactionId: string
): Promise<void> {
  const path = `${userPath(uid, 'transactions')}/${transactionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', transactionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 4. Invoices (NF-e / NFS-e / NFC-e)
export async function createInvoice(
  uid: string,
  input: {
    number: string;
    series: string;
    type: InvoiceType;
    status: Exclude<InvoiceStatus, 'cancelled'>;
    customerName: string;
    customerDoc: string;
    customerEmail?: string;
    customerAddress?: string;
    issueDate: string;
    dueDate: string;
    items: InvoiceItem[];
    subtotal: number;
    discount: number;
    taxIss: number;
    taxPis: number;
    taxCofins: number;
    taxIrrf: number;
    taxCsll: number;
    estimatedDas: number;
    totalAmount: number;
    netAmount: number;
    notes?: string;
    companyCnpj?: string;
    createReceivable?: boolean;
    bankAccountId?: string;
    nextSequenceNumber?: number;
    hasExistingProfile?: boolean;
  }
): Promise<string> {
  const id = sanitizeId('inv');
  const path = `${userPath(uid, 'invoices')}/${id}`;
  const cleanItems = input.items.slice(0, 15).map((item) => ({
    description: item.description.trim().slice(0, 140),
    code: (item.code || '').trim().slice(0, 24),
    quantity: Math.max(0.01, Number(item.quantity) || 1),
    unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    total: Math.round(Math.max(0, Number(item.total) || 0) * 100) / 100,
  }));

  const accessKey =
    input.status === 'authorized'
      ? generateAccessKey(input.number, input.companyCnpj)
      : '';

  let linkedTransactionId = '';
  if (input.status === 'authorized' && input.createReceivable) {
    linkedTransactionId = await createTransaction(uid, {
      type: 'income',
      description: `${input.type} ${input.number} — ${input.customerName}`.slice(0, 160),
      counterparty: input.customerName.slice(0, 120),
      category: input.type === 'NFSe' ? 'Receita de Serviços' : 'Venda de Mercadorias',
      costCenter: 'Comercial',
      amount: input.netAmount > 0 ? input.netAmount : input.totalAmount,
      dueDate: input.dueDate,
      paymentDate: '',
      status: input.dueDate < todayIso() ? 'overdue' : 'pending',
      bankAccountId: input.bankAccountId || '',
      invoiceId: id,
      recurrence: 'none',
      reconciled: false,
      source: 'invoice',
      notes: `Gerado automaticamente pela ${input.type} nº ${input.number}`,
    });
  }

  try {
    await setDoc(doc(db, 'users', uid, 'invoices', id), {
      ownerId: uid,
      number: input.number.trim().slice(0, 32),
      series: input.series.trim().slice(0, 10),
      type: input.type,
      status: input.status,
      customerName: input.customerName.trim().slice(0, 140),
      customerDoc: input.customerDoc.trim().slice(0, 20),
      customerEmail: (input.customerEmail || '').trim().slice(0, 160),
      customerAddress: (input.customerAddress || '').trim().slice(0, 220),
      issueDate: input.issueDate.slice(0, 10),
      dueDate: input.dueDate.slice(0, 10),
      items: cleanItems,
      subtotal: Math.round(input.subtotal * 100) / 100,
      discount: Math.round(input.discount * 100) / 100,
      taxIss: Math.round(input.taxIss * 100) / 100,
      taxPis: Math.round(input.taxPis * 100) / 100,
      taxCofins: Math.round(input.taxCofins * 100) / 100,
      taxIrrf: Math.round(input.taxIrrf * 100) / 100,
      taxCsll: Math.round(input.taxCsll * 100) / 100,
      estimatedDas: Math.round(input.estimatedDas * 100) / 100,
      totalAmount: Math.round(input.totalAmount * 100) / 100,
      netAmount: Math.round(input.netAmount * 100) / 100,
      accessKey,
      notes: (input.notes || '').trim().slice(0, 500),
      cancelReason: '',
      linkedTransactionId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.nextSequenceNumber) {
      await incrementInvoiceSequence(
        uid,
        input.nextSequenceNumber,
        Boolean(input.hasExistingProfile)
      );
    }

    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function authorizeDraftInvoice(
  uid: string,
  inv: Invoice,
  companyCnpj?: string,
  createReceivable = true,
  bankAccountId = ''
): Promise<void> {
  const path = `${userPath(uid, 'invoices')}/${inv.id}`;
  const accessKey = inv.accessKey || generateAccessKey(inv.number, companyCnpj);
  let linkedTransactionId = inv.linkedTransactionId || '';

  if (createReceivable && !linkedTransactionId) {
    linkedTransactionId = await createTransaction(uid, {
      type: 'income',
      description: `${inv.type} ${inv.number} — ${inv.customerName}`.slice(0, 160),
      counterparty: inv.customerName.slice(0, 120),
      category: inv.type === 'NFSe' ? 'Receita de Serviços' : 'Venda de Mercadorias',
      costCenter: 'Comercial',
      amount: inv.netAmount > 0 ? inv.netAmount : inv.totalAmount,
      dueDate: inv.dueDate,
      paymentDate: '',
      status: inv.dueDate < todayIso() ? 'overdue' : 'pending',
      bankAccountId,
      invoiceId: inv.id,
      recurrence: 'none',
      reconciled: false,
      source: 'invoice',
      notes: `Gerado automaticamente pela ${inv.type} nº ${inv.number}`,
    });
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'invoices', inv.id), {
      status: 'authorized',
      accessKey,
      linkedTransactionId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelInvoice(
  uid: string,
  invoiceId: string,
  reason: string
): Promise<void> {
  const path = `${userPath(uid, 'invoices')}/${invoiceId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'invoices', invoiceId), {
      status: 'cancelled',
      cancelReason: reason.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDraftInvoice(
  uid: string,
  invoiceId: string
): Promise<void> {
  const path = `${userPath(uid, 'invoices')}/${invoiceId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'invoices', invoiceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 5. Categorization Rules
export async function createCategorizationRule(
  uid: string,
  input: {
    keyword: string;
    matchType: RuleMatchType;
    category: string;
    active?: boolean;
  }
): Promise<string> {
  const id = sanitizeId('rule');
  const path = `${userPath(uid, 'categorizationRules')}/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'categorizationRules', id), {
      ownerId: uid,
      keyword: input.keyword.trim().slice(0, 60),
      matchType: input.matchType,
      category: input.category.trim().slice(0, 60),
      active: input.active ?? true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCategorizationRule(
  uid: string,
  ruleId: string,
  active: boolean
): Promise<void> {
  const path = `${userPath(uid, 'categorizationRules')}/${ruleId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'categorizationRules', ruleId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCategorizationRule(
  uid: string,
  ruleId: string
): Promise<void> {
  const path = `${userPath(uid, 'categorizationRules')}/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'categorizationRules', ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 6. Alert Dismissals & Snoozes
export async function dismissOrSnoozeAlert(
  uid: string,
  transactionId: string,
  status: 'dismissed' | 'snoozed',
  snoozeUntil = ''
): Promise<void> {
  const safeId = `alert_${transactionId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `${userPath(uid, 'alerts')}/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'alerts', safeId), {
      ownerId: uid,
      transactionId: transactionId.slice(0, 128),
      status,
      snoozeUntil: snoozeUntil.slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAlertDismissal(
  uid: string,
  alertId: string
): Promise<void> {
  const path = `${userPath(uid, 'alerts')}/${alertId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'alerts', alertId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 7. Bank Statement Import Log & Batch Import
export async function commitBankImport(
  uid: string,
  bankAccountId: string,
  fileName: string,
  format: 'OFX' | 'CSV' | 'SYNC',
  entries: {
    externalRef: string;
    date: string;
    description: string;
    amount: number;
    type: TransactionType;
    category: string;
    autoCategorized: boolean;
  }[],
  skippedDuplicates: number
): Promise<void> {
  const batch = writeBatch(db);
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  let autoCategorizedCount = 0;

  entries.slice(0, 100).forEach((entry) => {
    const txId = sanitizeId('btx');
    if (entry.autoCategorized) autoCategorizedCount += 1;
    batch.set(doc(db, 'users', uid, 'transactions', txId), {
      ownerId: uid,
      type: entry.type,
      description: entry.description.trim().slice(0, 160),
      counterparty: '',
      category: entry.category.slice(0, 60),
      costCenter: 'Geral',
      amount: Math.round(Math.abs(entry.amount) * 100) / 100,
      dueDate: entry.date.slice(0, 10),
      paymentDate: entry.date.slice(0, 10),
      status: entry.type === 'income' ? 'received' : 'paid',
      bankAccountId: bankAccountId.slice(0, 128),
      invoiceId: '',
      recurrence: 'none',
      reconciled: true,
      source: 'bank_import',
      externalRef: entry.externalRef.slice(0, 100),
      notes: `Importado via ${format} (${fileName.slice(0, 60)})`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const logId = sanitizeId('imp');
  batch.set(doc(db, 'users', uid, 'imports', logId), {
    ownerId: uid,
    bankAccountId: bankAccountId.slice(0, 128),
    fileName: fileName.trim().slice(0, 140),
    format,
    importedCount: entries.length,
    skippedDuplicates,
    autoCategorizedCount,
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', uid, 'bankAccounts', bankAccountId), {
    connectionStatus: 'connected',
    lastSyncAt: nowStr,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath(uid, 'transactions'));
  }
}

// 8. Explicit One-Time Demo Seed (triggered ONLY by user button click)
export async function seedDemoAccountingData(
  uid: string,
  userEmail: string,
  existingProfile: CompanyProfile | null
): Promise<void> {
  const batch = writeBatch(db);
  const today = todayIso();
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

  // Company Profile
  const profileRef = doc(db, 'users', uid, 'profile', 'company');
  const profileBase = {
    razaoSocial: existingProfile?.razaoSocial || 'Almeida & Souza Soluções Digitais Ltda',
    nomeFantasia: existingProfile?.nomeFantasia || 'Almeida Digital',
    cnpj: existingProfile?.cnpj || '34.812.905/0001-42',
    inscricaoMunicipal: existingProfile?.inscricaoMunicipal || '4.829.103-2',
    inscricaoEstadual: existingProfile?.inscricaoEstadual || 'ISENTO',
    regimeTributario: existingProfile?.regimeTributario || ('simples_nacional' as TaxRegime),
    aliquotaSimples: existingProfile?.aliquotaSimples ?? 6.5,
    emailFiscal: existingProfile?.emailFiscal || userEmail || 'financeiro@almeidadigital.com.br',
    telefone: existingProfile?.telefone || '(11) 98421-3300',
    endereco: existingProfile?.endereco || 'Av. Paulista, 1842 — Conj. 142',
    cidadeUf: existingProfile?.cidadeUf || 'São Paulo / SP',
    invoicePrefix: existingProfile?.invoicePrefix || 'NFS',
    nextInvoiceNumber: 104,
    alertDaysBefore: existingProfile?.alertDaysBefore ?? 7,
    notifyOverdue: true,
    demoSeeded: true,
    updatedAt: serverTimestamp(),
  };
  if (existingProfile) {
    batch.update(profileRef, profileBase);
  } else {
    batch.set(profileRef, { ownerId: uid, ...profileBase, createdAt: serverTimestamp() });
  }

  // 2 Bank Accounts
  const banks: (Omit<BankAccount, 'createdAt' | 'updatedAt'> & { id: string })[] = [
    {
      id: 'demo_bank_nubank',
      ownerId: uid,
      name: 'Nubank PJ Principal',
      bankName: 'Nubank PJ',
      bankCode: '260',
      agency: '0001',
      accountNumber: '8492014-7',
      accountType: 'pagamento',
      initialBalance: 48200,
      connectionStatus: 'connected',
      lastSyncAt: nowStr,
      color: '#6D28D9',
    },
    {
      id: 'demo_bank_itau',
      ownerId: uid,
      name: 'Itaú Empresas Mov.',
      bankName: 'Itaú Empresas',
      bankCode: '341',
      agency: '0412',
      accountNumber: '52910-4',
      accountType: 'corrente',
      initialBalance: 24500,
      connectionStatus: 'connected',
      lastSyncAt: nowStr,
      color: '#EA580C',
    },
  ];
  banks.forEach(({ id, ...rest }) => {
    batch.set(doc(db, 'users', uid, 'bankAccounts', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // 10 Realistic Transactions spanning past 45 days, overdue, today, next 15 days
  const sampleTxs: {
    id: string;
    type: TransactionType;
    description: string;
    counterparty: string;
    category: string;
    costCenter: string;
    amount: number;
    offsetDays: number;
    status: TransactionStatus;
    bankAccountId: string;
    reconciled: boolean;
    source: TransactionSource;
    recurrence: RecurrenceType;
  }[] = [
    {
      id: 'demo_tx_01',
      type: 'income',
      description: 'Mensalidade SaaS — Grupo Horizonte',
      counterparty: 'Grupo Horizonte S.A.',
      category: 'Contratos Recorrentes',
      costCenter: 'Comercial',
      amount: 18500,
      offsetDays: -28,
      status: 'received',
      bankAccountId: 'demo_bank_nubank',
      reconciled: true,
      source: 'invoice',
      recurrence: 'monthly',
    },
    {
      id: 'demo_tx_02',
      type: 'income',
      description: 'Consultoria Arquitetura — Clínica Vida',
      counterparty: 'Clínica Vida Integrada',
      category: 'Consultoria',
      costCenter: 'Operações',
      amount: 14200,
      offsetDays: -14,
      status: 'received',
      bankAccountId: 'demo_bank_itau',
      reconciled: true,
      source: 'invoice',
      recurrence: 'none',
    },
    {
      id: 'demo_tx_03',
      type: 'income',
      description: 'Implantação ERP — Varejo Brasil',
      counterparty: 'Varejo Brasil Ltda',
      category: 'Receita de Serviços',
      costCenter: 'Comercial',
      amount: 22800,
      offsetDays: -4,
      status: 'received',
      bankAccountId: 'demo_bank_nubank',
      reconciled: false,
      source: 'manual',
      recurrence: 'none',
    },
    {
      id: 'demo_tx_04',
      type: 'expense',
      description: 'Folha de Pagamento Equipe',
      counterparty: 'Equipe Interna',
      category: 'Folha de Pagamento',
      costCenter: 'Administrativo',
      amount: 16400,
      offsetDays: -18,
      status: 'paid',
      bankAccountId: 'demo_bank_itau',
      reconciled: true,
      source: 'bank_import',
      recurrence: 'monthly',
    },
    {
      id: 'demo_tx_05',
      type: 'expense',
      description: 'AWS Cloud Hosting (Produção)',
      counterparty: 'Amazon Web Services',
      category: 'Software & Cloud',
      costCenter: 'Tecnologia',
      amount: 2180.5,
      offsetDays: -9,
      status: 'paid',
      bankAccountId: 'demo_bank_nubank',
      reconciled: true,
      source: 'bank_import',
      recurrence: 'monthly',
    },
    {
      id: 'demo_tx_06',
      type: 'expense',
      description: 'Aluguel Escritório Paulista',
      counterparty: 'Edifício Paulista Corporate',
      category: 'Aluguel & Condomínio',
      costCenter: 'Administrativo',
      amount: 5400,
      offsetDays: -2,
      status: 'overdue',
      bankAccountId: 'demo_bank_itau',
      reconciled: false,
      source: 'manual',
      recurrence: 'monthly',
    },
    {
      id: 'demo_tx_07',
      type: 'expense',
      description: 'Guia DAS — Simples Nacional',
      counterparty: 'Receita Federal do Brasil',
      category: 'Simples Nacional (DAS)',
      costCenter: 'Administrativo',
      amount: 3607.5,
      offsetDays: 2,
      status: 'pending',
      bankAccountId: 'demo_bank_nubank',
      reconciled: false,
      source: 'manual',
      recurrence: 'monthly',
    },
    {
      id: 'demo_tx_08',
      type: 'expense',
      description: 'Meta Ads — Campanha Q4',
      counterparty: 'Meta Platforms Brasil',
      category: 'Marketing & Publicidade',
      costCenter: 'Marketing',
      amount: 3250,
      offsetDays: 5,
      status: 'pending',
      bankAccountId: 'demo_bank_nubank',
      reconciled: false,
      source: 'manual',
      recurrence: 'none',
    },
    {
      id: 'demo_tx_09',
      type: 'income',
      description: 'NFS-e 103 — Construtora Álamo',
      counterparty: 'Construtora Álamo Ltda',
      category: 'Receita de Serviços',
      costCenter: 'Comercial',
      amount: 16800,
      offsetDays: 6,
      status: 'pending',
      bankAccountId: 'demo_bank_nubank',
      reconciled: false,
      source: 'invoice',
      recurrence: 'none',
    },
    {
      id: 'demo_tx_10',
      type: 'expense',
      description: 'Honorários Contabilidade Mensal',
      counterparty: 'Exata Contábil',
      category: 'Contabilidade & Jurídico',
      costCenter: 'Administrativo',
      amount: 1290,
      offsetDays: 12,
      status: 'pending',
      bankAccountId: 'demo_bank_itau',
      reconciled: false,
      source: 'manual',
      recurrence: 'monthly',
    },
  ];

  sampleTxs.forEach((tx) => {
    const dueDate = addDaysIso(today, tx.offsetDays);
    const settled = tx.status === 'paid' || tx.status === 'received';
    batch.set(doc(db, 'users', uid, 'transactions', tx.id), {
      ownerId: uid,
      type: tx.type,
      description: tx.description,
      counterparty: tx.counterparty,
      category: tx.category,
      costCenter: tx.costCenter,
      amount: tx.amount,
      dueDate,
      paymentDate: settled ? dueDate : '',
      status: tx.status,
      bankAccountId: tx.bankAccountId,
      invoiceId: '',
      recurrence: tx.recurrence,
      reconciled: tx.reconciled,
      source: tx.source,
      externalRef: tx.source === 'bank_import' ? `DEMO_${tx.id}` : '',
      notes: 'Registro de demonstração.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // 3 Sample Invoices
  const sampleInvoices = [
    {
      id: 'demo_inv_101',
      number: 'NFS-000101',
      series: '1',
      type: 'NFSe' as InvoiceType,
      status: 'authorized' as InvoiceStatus,
      customerName: 'Grupo Horizonte S.A.',
      customerDoc: '12.345.678/0001-90',
      customerEmail: 'contas@grupohorizonte.com.br',
      customerAddress: 'Av. Faria Lima, 3200 — São Paulo/SP',
      issueDate: addDaysIso(today, -32),
      dueDate: addDaysIso(today, -28),
      items: [
        {
          description: 'Assinatura plataforma gestão financeira — Plano Enterprise',
          code: '01.07',
          quantity: 1,
          unitPrice: 18500,
          total: 18500,
        },
      ],
      subtotal: 18500,
      discount: 0,
      taxIss: 555,
      taxPis: 0,
      taxCofins: 0,
      taxIrrf: 0,
      taxCsll: 0,
      estimatedDas: 1202.5,
      totalAmount: 18500,
      netAmount: 18500,
      accessKey: generateAccessKey('101', '34812905000142'),
      notes: 'Pagamento via Pix CNPJ.',
      cancelReason: '',
      linkedTransactionId: 'demo_tx_01',
    },
    {
      id: 'demo_inv_102',
      number: 'NFS-000102',
      series: '1',
      type: 'NFSe' as InvoiceType,
      status: 'authorized' as InvoiceStatus,
      customerName: 'Clínica Vida Integrada',
      customerDoc: '28.901.432/0001-11',
      customerEmail: 'financeiro@clinicavida.med.br',
      customerAddress: 'Rua Oscar Freire, 980 — São Paulo/SP',
      issueDate: addDaysIso(today, -20),
      dueDate: addDaysIso(today, -14),
      items: [
        {
          description: 'Consultoria técnica em automação fiscal e ERP',
          code: '01.06',
          quantity: 40,
          unitPrice: 355,
          total: 14200,
        },
      ],
      subtotal: 14200,
      discount: 0,
      taxIss: 426,
      taxPis: 0,
      taxCofins: 0,
      taxIrrf: 0,
      taxCsll: 0,
      estimatedDas: 923,
      totalAmount: 14200,
      netAmount: 14200,
      accessKey: generateAccessKey('102', '34812905000142'),
      notes: 'Faturamento aprovado pelo departamento de compras.',
      cancelReason: '',
      linkedTransactionId: 'demo_tx_02',
    },
    {
      id: 'demo_inv_103',
      number: 'NFS-000103',
      series: '1',
      type: 'NFSe' as InvoiceType,
      status: 'authorized' as InvoiceStatus,
      customerName: 'Construtora Álamo Ltda',
      customerDoc: '41.209.874/0001-55',
      customerEmail: 'pagamentos@alamoconstrutora.com.br',
      customerAddress: 'Av. Berrini, 1140 — São Paulo/SP',
      issueDate: addDaysIso(today, -3),
      dueDate: addDaysIso(today, 6),
      items: [
        {
          description: 'Desenvolvimento e integração de módulo financeiro',
          code: '01.01',
          quantity: 1,
          unitPrice: 17500,
          total: 17500,
        },
      ],
      subtotal: 17500,
      discount: 700,
      taxIss: 504,
      taxPis: 0,
      taxCofins: 0,
      taxIrrf: 0,
      taxCsll: 0,
      estimatedDas: 1092,
      totalAmount: 16800,
      netAmount: 16800,
      accessKey: generateAccessKey('103', '34812905000142'),
      notes: 'Desconto comercial de 4% aplicado para fechamento anual.',
      cancelReason: '',
      linkedTransactionId: 'demo_tx_09',
    },
  ];
  sampleInvoices.forEach(({ id, ...rest }) => {
    batch.set(doc(db, 'users', uid, 'invoices', id), {
      ownerId: uid,
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // 3 Auto-categorization Rules
  const rules: Omit<CategorizationRule, 'createdAt' | 'updatedAt'>[] = [
    {
      id: 'demo_rule_aws',
      ownerId: uid,
      keyword: 'AWS',
      matchType: 'expense',
      category: 'Software & Cloud',
      active: true,
    },
    {
      id: 'demo_rule_meta',
      ownerId: uid,
      keyword: 'Meta Ads',
      matchType: 'expense',
      category: 'Marketing & Publicidade',
      active: true,
    },
    {
      id: 'demo_rule_das',
      ownerId: uid,
      keyword: 'Simples Nacional',
      matchType: 'expense',
      category: 'Simples Nacional (DAS)',
      active: true,
    },
  ];
  rules.forEach(({ id, ...rest }) => {
    batch.set(doc(db, 'users', uid, 'categorizationRules', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // 1 Sample Import Log
  batch.set(doc(db, 'users', uid, 'imports', 'demo_imp_01'), {
    ownerId: uid,
    bankAccountId: 'demo_bank_nubank',
    fileName: 'extrato-nubank-pj.ofx',
    format: 'OFX',
    importedCount: 2,
    skippedDuplicates: 0,
    autoCategorizedCount: 2,
    createdAt: serverTimestamp(),
  } satisfies Omit<BankImportLog, 'id' | 'createdAt'> & { createdAt: unknown });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}
