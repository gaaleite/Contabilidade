import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ALL_CATEGORIES,
  type BankAccount,
  type Transaction,
} from '../types/accounting';
import {
  deleteTransaction,
  settleTransaction,
} from '../services/firestoreService';
import {
  downloadCsv,
  formatCurrency,
  formatCurrencyCompact,
  formatDateBR,
  getEffectiveStatus,
  getStatusLabel,
  isTransactionSettled,
} from '../utils/formatters';

interface CashFlowViewProps {
  uid: string;
  transactions: Transaction[];
  bankAccounts: BankAccount[];
  onNewTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
}

export function CashFlowView({
  uid,
  transactions,
  bankAccounts,
  onNewTransaction,
  onEditTransaction,
}: CashFlowViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'settled' | 'overdue'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => set.add(t.dueDate.slice(0, 7)));
    return Array.from(set).sort().reverse();
  }, [transactions]);

  const bankMap = useMemo(() => {
    const map = new Map<string, BankAccount>();
    bankAccounts.forEach((a) => map.set(a.id, a));
    return map;
  }, [bankAccounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        const eff = getEffectiveStatus(tx);
        if (statusFilter === 'pending' && eff !== 'pending') return false;
        if (statusFilter === 'overdue' && eff !== 'overdue') return false;
        if (statusFilter === 'settled' && !isTransactionSettled(tx)) return false;
        if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
        if (accountFilter !== 'all' && tx.bankAccountId !== accountFilter) return false;
        if (monthFilter !== 'all' && !tx.dueDate.startsWith(monthFilter)) return false;
        if (q) {
          const hay = `${tx.description} ${tx.counterparty || ''} ${tx.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }, [transactions, search, typeFilter, statusFilter, categoryFilter, accountFilter, monthFilter]);

  const summary = useMemo(() => {
    const totalIncome = filtered
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const totalExpense = filtered
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    const openCount = filtered.filter((t) => !isTransactionSettled(t)).length;
    return {
      totalIncome,
      totalExpense,
      net: totalIncome - totalExpense,
      openCount,
    };
  }, [filtered]);

  const cumulativeSeries = useMemo(() => {
    const byDate = new Map<string, number>();
    [...filtered]
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .forEach((tx) => {
        const delta = tx.type === 'income' ? tx.amount : tx.type === 'expense' ? -tx.amount : 0;
        byDate.set(tx.dueDate, (byDate.get(tx.dueDate) || 0) + delta);
      });
    let running = 0;
    return Array.from(byDate.entries()).map(([date, delta]) => {
      running += delta;
      const [, m, d] = date.split('-');
      return { label: `${d}/${m}`, saldo: Math.round(running * 100) / 100 };
    });
  }, [filtered]);

  const handleToggleSettle = async (tx: Transaction) => {
    setBusyId(tx.id);
    try {
      await settleTransaction(uid, tx, !isTransactionSettled(tx));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteTransaction(uid, id);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'fluxo-de-caixa.csv',
      ['Vencimento', 'Liquidação', 'Tipo', 'Descrição', 'Contraparte', 'Categoria', 'Centro de Custo', 'Conta', 'Situação', 'Conciliado', 'Valor'],
      filtered.map((tx) => [
        formatDateBR(tx.dueDate),
        tx.paymentDate ? formatDateBR(tx.paymentDate) : '',
        tx.type === 'income' ? 'Receita' : tx.type === 'expense' ? 'Despesa' : 'Transferência',
        tx.description,
        tx.counterparty || '',
        tx.category,
        tx.costCenter || 'Geral',
        bankMap.get(tx.bankAccountId || '')?.name || '',
        getStatusLabel(getEffectiveStatus(tx)),
        tx.reconciled ? 'Sim' : 'Não',
        (tx.type === 'expense' ? -tx.amount : tx.amount).toFixed(2).replace('.', ','),
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Entradas (filtro atual)</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-emerald-700 mt-1">
            {formatCurrency(summary.totalIncome)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Saídas (filtro atual)</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
            {formatCurrency(summary.totalExpense)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Saldo líquido do período</p>
          <p
            className={`font-mono tabular-nums text-xl font-semibold mt-1 ${
              summary.net >= 0 ? 'text-[#0F766E]' : 'text-red-700'
            }`}
          >
            {formatCurrency(summary.net)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Lançamentos exibidos</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
            {filtered.length}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">
              ({summary.openCount} em aberto)
            </span>
          </p>
        </div>
      </div>

      {/* Live Cumulative Flow Chart */}
      {cumulativeSeries.length > 1 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Curva acumulada do período filtrado
          </h2>
          <div className="h-[180px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cumulativeSeries} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="cashGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F766E" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0F766E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v: number) => formatCurrencyCompact(v)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  formatter={(v: unknown) => [formatCurrency(Number(v) || 0), 'Saldo acumulado']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono, monospace',
                  }}
                />
                <Area type="monotone" dataKey="saldo" stroke="#0F766E" strokeWidth={2} fill="url(#cashGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Filter Toolbar + Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por descrição, cliente ou categoria..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={onNewTransaction}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo lançamento
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'income', label: 'Receitas' },
                  { id: 'expense', label: 'Despesas' },
                  { id: 'transfer', label: 'Transf.' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTypeFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    typeFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="all">Todas as situações</option>
              <option value="pending">Em aberto</option>
              <option value="overdue">Vencidos</option>
              <option value="settled">Liquidados</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 max-w-[180px]"
            >
              <option value="all">Todas as categorias</option>
              {ALL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="all">Todas as contas</option>
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="all">Todos os meses</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">
                Nenhum lançamento encontrado
              </p>
              <p className="text-xs text-slate-500">
                Ajuste os filtros ou registre um novo lançamento financeiro.
              </p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Vencimento</th>
                  <th className="py-2.5 px-4">Descrição</th>
                  <th className="py-2.5 px-4">Categoria</th>
                  <th className="py-2.5 px-4">Conta</th>
                  <th className="py-2.5 px-4">Situação</th>
                  <th className="py-2.5 px-4 text-right">Valor</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tx) => {
                  const eff = getEffectiveStatus(tx);
                  const settled = isTransactionSettled(tx);
                  const acc = bankMap.get(tx.bankAccountId || '');
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatDateBR(tx.dueDate)}
                        {tx.reconciled && (
                          <span className="block text-[10px] font-sans text-[#0F766E]">
                            Conciliado
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        <p className="font-medium text-slate-900">{tx.description}</p>
                        {(tx.counterparty || tx.source === 'invoice' || tx.source === 'bank_import') && (
                          <p className="text-xs text-slate-500">
                            {tx.counterparty || ''}
                            {tx.counterparty && tx.source !== 'manual' ? ' · ' : ''}
                            {tx.source === 'invoice'
                              ? 'Origem: NF'
                              : tx.source === 'bank_import'
                                ? 'Extrato bancário'
                                : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {acc?.name || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            settled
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
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          tx.type === 'income'
                            ? 'text-emerald-700'
                            : tx.type === 'expense'
                              ? 'text-slate-900'
                              : 'text-slate-600'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''}{' '}
                        {formatCurrency(tx.amount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => void handleToggleSettle(tx)}
                            title={settled ? 'Estornar baixa' : 'Dar baixa'}
                            className="p-1.5 text-slate-500 hover:text-[#0F766E] hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            {settled ? (
                              <Undo2 className="w-4 h-4" />
                            ) : (
                              <Check className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            title="Editar"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === tx.id ? (
                            <button
                              type="button"
                              disabled={busyId === tx.id}
                              onClick={() => void handleDelete(tx.id)}
                              className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              title="Excluir"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
