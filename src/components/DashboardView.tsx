import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  Landmark,
  Plus,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppView,
  BankAccount,
  Invoice,
  Transaction,
} from '../types/accounting';
import { settleTransaction } from '../services/firestoreService';
import {
  addDaysIso,
  diffDaysFromToday,
  formatCurrency,
  formatCurrencyCompact,
  formatDateBR,
  formatPercent,
  getEffectiveStatus,
  getStatusLabel,
  isTransactionSettled,
  todayIso,
} from '../utils/formatters';

interface DashboardViewProps {
  uid: string;
  transactions: Transaction[];
  bankAccounts: BankAccount[];
  invoices: Invoice[];
  alertDaysBefore: number;
  loading: boolean;
  onNavigate: (view: AppView) => void;
  onNewTransaction: () => void;
  onNewInvoice: () => void;
  onLoadDemo: () => Promise<void>;
  seedingDemo: boolean;
}

type CashRange = '7d' | '30d' | '90d' | '12m';

const PIE_COLORS = ['#0F766E', '#334155', '#64748B', '#D97706', '#0284C7', '#94A3B8'];

export function DashboardView({
  uid,
  transactions,
  bankAccounts,
  invoices,
  alertDaysBefore,
  loading,
  onNavigate,
  onNewTransaction,
  onNewInvoice,
  onLoadDemo,
  seedingDemo,
}: DashboardViewProps) {
  const [range, setRange] = useState<CashRange>('30d');
  const [settlingId, setSettlingId] = useState<string | null>(null);

  const today = todayIso();
  const currentMonth = today.slice(0, 7);

  const metrics = useMemo(() => {
    const initialTotal = bankAccounts.reduce((s, a) => s + a.initialBalance, 0);
    const settledDelta = transactions.reduce((s, tx) => {
      if (!isTransactionSettled(tx)) return s;
      if (tx.type === 'income') return s + tx.amount;
      if (tx.type === 'expense') return s - tx.amount;
      return s;
    }, 0);
    const currentBalance = initialTotal + settledDelta;

    const monthIncome = transactions
      .filter((t) => t.type === 'income' && t.dueDate.startsWith(currentMonth))
      .reduce((s, t) => s + t.amount, 0);
    const monthExpense = transactions
      .filter((t) => t.type === 'expense' && t.dueDate.startsWith(currentMonth))
      .reduce((s, t) => s + t.amount, 0);
    const monthResult = monthIncome - monthExpense;
    const netMargin = monthIncome > 0 ? (monthResult / monthIncome) * 100 : 0;

    const receivablesOpen = transactions
      .filter((t) => t.type === 'income' && !isTransactionSettled(t))
      .reduce((s, t) => s + t.amount, 0);
    const payablesOpen = transactions
      .filter((t) => t.type === 'expense' && !isTransactionSettled(t))
      .reduce((s, t) => s + t.amount, 0);
    const overdueCount = transactions.filter(
      (t) => !isTransactionSettled(t) && t.dueDate < today
    ).length;

    const authorizedInvoicesMonth = invoices.filter(
      (i) => i.status === 'authorized' && i.issueDate.startsWith(currentMonth)
    ).length;

    return {
      currentBalance,
      monthIncome,
      monthExpense,
      monthResult,
      netMargin,
      receivablesOpen,
      payablesOpen,
      overdueCount,
      authorizedInvoicesMonth,
    };
  }, [transactions, bankAccounts, invoices, currentMonth, today]);

  // Interactive Cash Flow Series
  const cashFlowSeries = useMemo(() => {
    const baseBalance = bankAccounts.reduce((s, a) => s + a.initialBalance, 0);

    if (range === '12m') {
      const buckets: { label: string; key: string; entradas: number; saidas: number; saldo: number }[] = [];
      const now = new Date();
      for (let i = 11; i >= 0; i--) {
        const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const label = dt.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
        buckets.push({ label, key, entradas: 0, saidas: 0, saldo: 0 });
      }
      transactions.forEach((tx) => {
        const key = (tx.paymentDate || tx.dueDate).slice(0, 7);
        const bucket = buckets.find((b) => b.key === key);
        if (bucket) {
          if (tx.type === 'income') bucket.entradas += tx.amount;
          if (tx.type === 'expense') bucket.saidas += tx.amount;
        }
      });
      let running = baseBalance;
      return buckets.map((b) => {
        running += b.entradas - b.saidas;
        return {
          ...b,
          saldo: Math.round(running * 100) / 100,
        };
      });
    }

    const daysBack = range === '7d' ? 6 : range === '30d' ? 21 : 60;
    const daysAhead = range === '7d' ? 3 : range === '30d' ? 9 : 30;
    const startDate = addDaysIso(today, -daysBack);
    const totalDays = daysBack + daysAhead + 1;
    const step = range === '90d' ? 5 : range === '30d' ? 2 : 1;

    // Pre-start balance
    let running = baseBalance;
    transactions.forEach((tx) => {
      const d = tx.paymentDate || tx.dueDate;
      if (d < startDate) {
        if (tx.type === 'income') running += tx.amount;
        if (tx.type === 'expense') running -= tx.amount;
      }
    });

    const points: { label: string; key: string; entradas: number; saidas: number; saldo: number }[] = [];
    for (let offset = 0; offset < totalDays; offset += step) {
      const winStart = addDaysIso(startDate, offset);
      const winEnd = addDaysIso(startDate, offset + step - 1);
      let entradas = 0;
      let saidas = 0;
      transactions.forEach((tx) => {
        const d = tx.paymentDate || tx.dueDate;
        if (d >= winStart && d <= winEnd) {
          if (tx.type === 'income') entradas += tx.amount;
          if (tx.type === 'expense') saidas += tx.amount;
        }
      });
      running += entradas - saidas;
      const [, mm, dd] = winStart.split('-');
      points.push({
        label: `${dd}/${mm}`,
        key: winStart,
        entradas: Math.round(entradas * 100) / 100,
        saidas: Math.round(saidas * 100) / 100,
        saldo: Math.round(running * 100) / 100,
      });
    }
    return points;
  }, [transactions, bankAccounts, range, today]);

  // Expense breakdown by category
  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    transactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        map.set(t.category, (map.get(t.category) || 0) + t.amount);
      });
    const list = Array.from(map.entries())
      .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
      .sort((a, b) => b.value - a.value);
    const total = list.reduce((s, i) => s + i.value, 0);
    return { items: list.slice(0, 6), total };
  }, [transactions]);

  // Upcoming / overdue alerts
  const urgentItems = useMemo(() => {
    return transactions
      .filter((t) => !isTransactionSettled(t))
      .map((t) => ({ tx: t, days: diffDaysFromToday(t.dueDate) }))
      .filter(({ days }) => days <= Math.max(alertDaysBefore, 7))
      .sort((a, b) => a.days - b.days)
      .slice(0, 5);
  }, [transactions, alertDaysBefore]);

  // Account balances
  const accountSummaries = useMemo(() => {
    return bankAccounts.map((acc) => {
      const delta = transactions.reduce((s, tx) => {
        if (tx.bankAccountId !== acc.id || !isTransactionSettled(tx)) return s;
        if (tx.type === 'income') return s + tx.amount;
        if (tx.type === 'expense') return s - tx.amount;
        return s;
      }, 0);
      return { ...acc, currentBalance: acc.initialBalance + delta };
    });
  }, [bankAccounts, transactions]);

  const recentTxs = useMemo(() => {
    return [...transactions]
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
      .slice(0, 6);
  }, [transactions]);

  const handleQuickSettle = async (tx: Transaction) => {
    setSettlingId(tx.id);
    try {
      await settleTransaction(uid, tx, true);
    } finally {
      setSettlingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  const isEmpty =
    transactions.length === 0 &&
    bankAccounts.length === 0 &&
    invoices.length === 0;

  if (isEmpty) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-2xl mx-auto text-center space-y-5 mt-8">
        <div className="w-12 h-12 rounded-full bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center mx-auto">
          <Landmark className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Bem-vindo ao ContábilClaro
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Seu ambiente contábil está pronto e protegido. Comece registrando seu primeiro lançamento, emitindo uma nota fiscal ou carregue um conjunto de dados fictícios de demonstração para explorar todos os gráficos e relatórios.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onNewTransaction}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Primeiro lançamento
          </button>
          <button
            type="button"
            onClick={onNewInvoice}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm font-medium hover:bg-slate-50 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            Emitir nota fiscal
          </button>
          <button
            type="button"
            disabled={seedingDemo}
            onClick={() => void onLoadDemo()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-[#0F766E] hover:bg-[#0F766E]/5 disabled:opacity-50 cursor-pointer"
          >
            {seedingDemo ? 'Carregando exemplo...' : 'Carregar dados de demonstração'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Saldo consolidado</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {formatCurrency(metrics.currentBalance)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {bankAccounts.length} conta{bankAccounts.length === 1 ? '' : 's'} ·{' '}
            {metrics.authorizedInvoicesMonth} NF emitida{metrics.authorizedInvoicesMonth === 1 ? '' : 's'} no mês
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 flex items-center justify-between">
            <span>Receitas do mês</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-700" />
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {formatCurrency(metrics.monthIncome)}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
            <span className="font-sans">A receber: </span>
            {formatCurrency(metrics.receivablesOpen)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 flex items-center justify-between">
            <span>Despesas do mês</span>
            <ArrowDownRight className="w-4 h-4 text-slate-600" />
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {formatCurrency(metrics.monthExpense)}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
            <span className="font-sans">A pagar: </span>
            {formatCurrency(metrics.payablesOpen)}
            {metrics.overdueCount > 0 && (
              <span className="text-red-700 font-sans"> · {metrics.overdueCount} vencido{metrics.overdueCount > 1 ? 's' : ''}</span>
            )}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Resultado líquido (mês)</p>
          <p
            className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
              metrics.monthResult >= 0 ? 'text-[#0F766E]' : 'text-red-700'
            }`}
          >
            {formatCurrency(metrics.monthResult)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            Margem líquida:{' '}
            <span className="font-mono tabular-nums font-medium text-slate-800">
              {formatPercent(metrics.netMargin)}
            </span>
          </p>
        </div>
      </section>

      {/* Main Interactive Cash Flow Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Fluxo de caixa em tempo real
            </h2>
            <p className="text-xs text-slate-500">
              Entradas, saídas e evolução do saldo acumulado (realizado + previsto)
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: '7d', label: '7 dias' },
                { id: '30d', label: '30 dias' },
                { id: '90d', label: '90 dias' },
                { id: '12m', label: '12 meses' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  range === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={cashFlowSeries} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v: number) => formatCurrencyCompact(v)}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
                width={68}
              />
              <Tooltip
                formatter={(value: unknown, name: unknown) => [
                  formatCurrency(Number(value) || 0),
                  name === 'entradas'
                    ? 'Entradas'
                    : name === 'saidas'
                      ? 'Saídas'
                      : 'Saldo acumulado',
                ]}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'IBM Plex Mono, monospace',
                }}
              />
              <Bar dataKey="entradas" fill="#0F766E" radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Bar dataKey="saidas" fill="#CBD5E1" radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Line
                type="monotone"
                dataKey="saldo"
                stroke="#0F172A"
                strokeWidth={2}
                dot={{ r: 2.5, fill: '#0F172A' }}
                activeDot={{ r: 4 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap items-center gap-6 mt-4 pt-4 border-t border-slate-100 text-xs text-slate-600">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-2.5 rounded-xs bg-[#0F766E]" />
            Entradas
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-2.5 rounded-xs bg-[#CBD5E1]" />
            Saídas
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-4 h-0.5 bg-[#0F172A]" />
            Saldo acumulado
          </span>
        </div>
      </section>

      {/* Secondary Row: Expenses by Category + Due Date Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Despesas por categoria
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              Ver DRE completo
            </button>
          </div>
          {expenseByCategory.items.length === 0 ? (
            <p className="text-sm text-slate-500 my-auto text-center py-8">
              Nenhuma despesa registrada ainda.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center flex-1">
              <div className="h-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseByCategory.items}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {expenseByCategory.items.map((_, index) => (
                        <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => formatCurrency(Number(val) || 0)}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #CBD5E1',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2.5 text-xs">
                {expenseByCategory.items.map((item, idx) => (
                  <li key={item.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0 text-slate-700">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 font-medium shrink-0">
                      {formatCurrency(item.value)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Alertas de vencimento
              </h2>
              <p className="text-xs text-slate-500">
                Vencidos e a vencer nos próximos {Math.max(alertDaysBefore, 7)} dias
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              Central de alertas
            </button>
          </div>

          {urgentItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 mx-auto" />
              <p className="text-sm text-slate-700 font-medium">Tudo em dia</p>
              <p className="text-xs text-slate-500">
                Nenhum vencimento crítico para o período configurado.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {urgentItems.map(({ tx, days }) => {
                const isOverdue = days < 0;
                const isToday = days === 0;
                return (
                  <div
                    key={tx.id}
                    className="py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {tx.description}
                      </p>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                        {isOverdue ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Venceu há {Math.abs(days)} dia{Math.abs(days) > 1 ? 's' : ''}
                          </span>
                        ) : isToday ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Vence hoje
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Vence em {days} dia{days > 1 ? 's' : ''}
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatDateBR(tx.dueDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{tx.category}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-semibold ${
                          tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '−'} {formatCurrency(tx.amount)}
                      </span>
                      <button
                        type="button"
                        disabled={settlingId === tx.id}
                        onClick={() => void handleQuickSettle(tx)}
                        className="px-3 py-1.5 text-xs font-medium text-[#0F766E] border border-[#0F766E]/30 hover:bg-[#0F766E]/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {settlingId === tx.id
                          ? '...'
                          : tx.type === 'income'
                            ? 'Receber'
                            : 'Pagar'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Bottom Row: Bank Accounts + Recent Transactions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Contas bancárias
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('banking')}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              Gerenciar / OFX
            </button>
          </div>
          {accountSummaries.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Nenhuma conta conectada.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {accountSummaries.map((acc) => (
                <div key={acc.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{acc.name}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {acc.bankName}
                      {acc.accountNumber ? ` · ${acc.accountNumber}` : ''}
                    </p>
                  </div>
                  <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 shrink-0">
                    {formatCurrency(acc.currentBalance)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Últimos lançamentos
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('cashflow')}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              Ver todos
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="pb-2.5 pr-3">Descrição</th>
                  <th className="pb-2.5 pr-3">Categoria</th>
                  <th className="pb-2.5 pr-3">Vencimento</th>
                  <th className="pb-2.5 pr-3">Situação</th>
                  <th className="pb-2.5 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentTxs.map((tx) => {
                  const eff = getEffectiveStatus(tx);
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 pr-3 font-medium text-slate-900 max-w-[220px] truncate">
                        {tx.description}
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-600 whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3 pr-3 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateBR(tx.dueDate)}
                      </td>
                      <td className="py-3 pr-3 text-xs whitespace-nowrap">
                        <span
                          className={
                            eff === 'paid' || eff === 'received'
                              ? 'text-emerald-700 font-medium'
                              : eff === 'overdue'
                                ? 'text-red-700 font-medium'
                                : 'text-amber-700 font-medium'
                          }
                        >
                          {getStatusLabel(eff)}
                        </span>
                      </td>
                      <td
                        className={`py-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '−'} {formatCurrency(tx.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
