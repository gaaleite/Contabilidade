import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { CashFlowView } from './components/CashFlowView';
import { InvoicesView } from './components/InvoicesView';
import { BankingView } from './components/BankingView';
import { ReportsView } from './components/ReportsView';
import { AlertsView } from './components/AlertsView';
import { SettingsView } from './components/SettingsView';
import { TransactionModal } from './components/TransactionModal';
import { InvoiceModal } from './components/InvoiceModal';
import { seedDemoAccountingData } from './services/firestoreService';
import type {
  AlertDismissal,
  AppView,
  BankAccount,
  BankImportLog,
  CategorizationRule,
  CompanyProfile,
  Invoice,
  Transaction,
} from './types/accounting';
import { diffDaysFromToday, isTransactionSettled, todayIso } from './utils/formatters';

function AccountingWorkspace() {
  const { user, authReady } = useAuth();
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [rules, setRules] = useState<CategorizationRule[]>([]);
  const [alertDismissals, setAlertDismissals] = useState<AlertDismissal[]>([]);
  const [importLogs, setImportLogs] = useState<BankImportLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) {
      setCompany(null);
      setBankAccounts([]);
      setTransactions([]);
      setInvoices([]);
      setRules([]);
      setAlertDismissals([]);
      setImportLogs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let settledFlags = 0;
    const markReady = () => {
      settledFlags += 1;
      if (settledFlags >= 3) setLoading(false);
    };

    const unsubs: (() => void)[] = [];

    // Profile doc
    const profilePath = `users/${uid}/profile/company`;
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid, 'profile', 'company'),
        (snap) => {
          setCompany(snap.exists() ? (snap.data() as CompanyProfile) : null);
          markReady();
        },
        (error) => handleFirestoreError(error, OperationType.GET, profilePath)
      )
    );

    // Bank Accounts
    const banksPath = `users/${uid}/bankAccounts`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'bankAccounts'), where('ownerId', '==', uid), limit(30)),
        (snap) => {
          setBankAccounts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BankAccount, 'id'>) })));
          markReady();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, banksPath)
      )
    );

    // Transactions (real-time cash flow)
    const txsPath = `users/${uid}/transactions`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid), limit(300)),
        (snap) => {
          setTransactions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Transaction, 'id'>) })));
          markReady();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, txsPath)
      )
    );

    // Invoices
    const invPath = `users/${uid}/invoices`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'invoices'), where('ownerId', '==', uid), limit(150)),
        (snap) => {
          setInvoices(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, invPath)
      )
    );

    // Categorization Rules
    const rulesPath = `users/${uid}/categorizationRules`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'categorizationRules'), where('ownerId', '==', uid), limit(100)),
        (snap) => {
          setRules(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CategorizationRule, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, rulesPath)
      )
    );

    // Alert dismissals
    const alertsPath = `users/${uid}/alerts`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'alerts'), where('ownerId', '==', uid), limit(150)),
        (snap) => {
          setAlertDismissals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AlertDismissal, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, alertsPath)
      )
    );

    // Import logs
    const importsPath = `users/${uid}/imports`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'imports'), where('ownerId', '==', uid), limit(40)),
        (snap) => {
          setImportLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BankImportLog, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, importsPath)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid]);

  const alertDaysBefore = company?.alertDaysBefore ?? 7;

  const alertCount = useMemo(() => {
    const today = todayIso();
    const dismissed = new Set(
      alertDismissals
        .filter((d) => d.status === 'dismissed' || (d.snoozeUntil && d.snoozeUntil > today))
        .map((d) => d.transactionId)
    );
    return transactions.filter((t) => {
      if (isTransactionSettled(t) || dismissed.has(t.id)) return false;
      const days = diffDaysFromToday(t.dueDate);
      return days <= alertDaysBefore;
    }).length;
  }, [transactions, alertDismissals, alertDaysBefore]);

  const handleLoadDemo = async () => {
    if (!uid || seedingDemo) return;
    setSeedingDemo(true);
    try {
      await seedDemoAccountingData(uid, user?.email || '', company);
    } finally {
      setSeedingDemo(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center">
        <p className="text-sm text-slate-500">Carregando ambiente contábil...</p>
      </div>
    );
  }

  if (!user || !uid) {
    return <AuthGate />;
  }

  return (
    <Layout
      activeView={activeView}
      onNavigate={setActiveView}
      alertCount={alertCount}
      companyName={company?.nomeFantasia || company?.razaoSocial || user.displayName || 'Minha Empresa'}
      onQuickTransaction={() => {
        setEditingTx(null);
        setTxModalOpen(true);
      }}
      onQuickInvoice={() => setInvModalOpen(true)}
    >
      {activeView === 'dashboard' && (
        <DashboardView
          uid={uid}
          transactions={transactions}
          bankAccounts={bankAccounts}
          invoices={invoices}
          alertDaysBefore={alertDaysBefore}
          loading={loading}
          onNavigate={setActiveView}
          onNewTransaction={() => {
            setEditingTx(null);
            setTxModalOpen(true);
          }}
          onNewInvoice={() => setInvModalOpen(true)}
          onLoadDemo={handleLoadDemo}
          seedingDemo={seedingDemo}
        />
      )}

      {activeView === 'cashflow' && (
        <CashFlowView
          uid={uid}
          transactions={transactions}
          bankAccounts={bankAccounts}
          onNewTransaction={() => {
            setEditingTx(null);
            setTxModalOpen(true);
          }}
          onEditTransaction={(tx) => {
            setEditingTx(tx);
            setTxModalOpen(true);
          }}
        />
      )}

      {activeView === 'invoices' && (
        <InvoicesView
          uid={uid}
          invoices={invoices}
          company={company}
          bankAccounts={bankAccounts}
          onNewInvoice={() => setInvModalOpen(true)}
        />
      )}

      {activeView === 'banking' && (
        <BankingView
          uid={uid}
          bankAccounts={bankAccounts}
          transactions={transactions}
          rules={rules}
          importLogs={importLogs}
        />
      )}

      {activeView === 'reports' && (
        <ReportsView
          transactions={transactions}
          invoices={invoices}
          company={company}
        />
      )}

      {activeView === 'alerts' && (
        <AlertsView
          uid={uid}
          transactions={transactions}
          alertDismissals={alertDismissals}
          alertDaysBefore={alertDaysBefore}
        />
      )}

      {activeView === 'settings' && (
        <SettingsView
          uid={uid}
          userEmail={user.email || ''}
          company={company}
          transactions={transactions}
          invoices={invoices}
          bankAccounts={bankAccounts}
          rules={rules}
          onLoadDemo={handleLoadDemo}
          seedingDemo={seedingDemo}
        />
      )}

      <TransactionModal
        open={txModalOpen}
        uid={uid}
        bankAccounts={bankAccounts}
        editing={editingTx}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
      />

      <InvoiceModal
        open={invModalOpen}
        uid={uid}
        company={company}
        bankAccounts={bankAccounts}
        onClose={() => setInvModalOpen(false)}
      />
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AccountingWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
