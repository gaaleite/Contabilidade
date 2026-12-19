import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BellOff,
  CalendarClock,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import type { AlertDismissal, Transaction } from '../types/accounting';
import {
  dismissOrSnoozeAlert,
  rescheduleTransaction,
  settleTransaction,
} from '../services/firestoreService';
import {
  addDaysIso,
  diffDaysFromToday,
  formatCurrency,
  formatDateBR,
  isTransactionSettled,
  todayIso,
} from '../utils/formatters';

interface AlertsViewProps {
  uid: string;
  transactions: Transaction[];
  alertDismissals: AlertDismissal[];
  alertDaysBefore: number;
}

export function AlertsView({
  uid,
  transactions,
  alertDismissals,
  alertDaysBefore,
}: AlertsViewProps) {
  const [filter, setFilter] = useState<'active' | 'overdue' | 'week' | 'month'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [snoozingTx, setSnoozingTx] = useState<Transaction | null>(null);
  const [newDueDate, setNewDueDate] = useState(todayIso());

  const dismissedSet = useMemo(() => {
    const today = todayIso();
    const map = new Map<string, AlertDismissal>();
    alertDismissals.forEach((d) => {
      if (d.status === 'dismissed' || (d.snoozeUntil && d.snoozeUntil > today)) {
        map.set(d.transactionId, d);
      }
    });
    return map;
  }, [alertDismissals]);

  const classified = useMemo(() => {
    const open = transactions
      .filter((t) => !isTransactionSettled(t))
      .map((tx) => ({
        tx,
        days: diffDaysFromToday(tx.dueDate),
        dismissed: dismissedSet.has(tx.id),
      }))
      .sort((a, b) => a.days - b.days);

    const overdue = open.filter((x) => x.days < 0 && !x.dismissed);
    const dueToday = open.filter((x) => x.days === 0 && !x.dismissed);
    const next7 = open.filter((x) => x.days > 0 && x.days <= 7 && !x.dismissed);
    const next30 = open.filter((x) => x.days > 7 && x.days <= 30 && !x.dismissed);

    return { overdue, dueToday, next7, next30, allOpen: open };
  }, [transactions, dismissedSet]);

  const visibleList = useMemo(() => {
    switch (filter) {
      case 'overdue':
        return classified.overdue;
      case 'week':
        return [...classified.dueToday, ...classified.next7];
      case 'month':
        return [...classified.dueToday, ...classified.next7, ...classified.next30];
      case 'active':
      default:
        return [
          ...classified.overdue,
          ...classified.dueToday,
          ...classified.next7,
          ...classified.next30.filter((i) => i.days <= Math.max(alertDaysBefore, 30)),
        ];
    }
  }, [classified, filter, alertDaysBefore]);

  const totalOverduePay = classified.overdue
    .filter((i) => i.tx.type === 'expense')
    .reduce((s, i) => s + i.tx.amount, 0);
  const totalWeekPay = [...classified.dueToday, ...classified.next7]
    .filter((i) => i.tx.type === 'expense')
    .reduce((s, i) => s + i.tx.amount, 0);
  const totalWeekRecv = [...classified.dueToday, ...classified.next7]
    .filter((i) => i.tx.type === 'income')
    .reduce((s, i) => s + i.tx.amount, 0);

  const handleSettle = async (tx: Transaction) => {
    setBusyId(tx.id);
    try {
      await settleTransaction(uid, tx, true);
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (txId: string) => {
    setBusyId(txId);
    try {
      await dismissOrSnoozeAlert(uid, txId, 'dismissed');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!snoozingTx || !newDueDate) return;
    setBusyId(snoozingTx.id);
    try {
      await rescheduleTransaction(uid, snoozingTx.id, newDueDate);
      setSnoozingTx(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-red-700" />
            Vencidos (a pagar)
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
            {formatCurrency(totalOverduePay)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {classified.overdue.length} conta{classified.overdue.length === 1 ? '' : 's'} em atraso
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-amber-700" />
            A pagar (próx. 7 dias)
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {formatCurrency(totalWeekPay)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Inclui vencimentos de hoje
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            A receber (próx. 7 dias)
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {formatCurrency(totalWeekRecv)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Antecedência configurada: {alertDaysBefore} dias
          </p>
        </div>
      </div>

      {/* Filter & List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'active', label: 'Todos ativos' },
                { id: 'overdue', label: `Vencidos (${classified.overdue.length})` },
                { id: 'week', label: `Próx. 7 dias (${classified.dueToday.length + classified.next7.length})` },
                { id: 'month', label: 'Próx. 30 dias' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {visibleList.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-emerald-700 mx-auto" />
            <p className="text-sm font-medium text-slate-900">
              Nenhum alerta pendente neste filtro
            </p>
            <p className="text-xs text-slate-500">
              Suas obrigações e recebimentos estão em dia.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleList.map(({ tx, days }) => {
              const isOverdue = days < 0;
              const isToday = days === 0;
              return (
                <div
                  key={tx.id}
                  className="p-4 sm:px-6 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-medium text-slate-900">
                      {tx.description}
                    </p>
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span
                        className={
                          isOverdue
                            ? 'text-red-700 font-medium'
                            : isToday
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-700 font-medium'
                        }
                      >
                        {isOverdue
                          ? `Atrasado há ${Math.abs(days)} dia${Math.abs(days) > 1 ? 's' : ''}`
                          : isToday
                            ? 'Vence hoje'
                            : `Vence em ${days} dia${days > 1 ? 's' : ''}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDateBR(tx.dueDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tx.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tx.type === 'income' ? 'A receber' : 'A pagar'}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono tabular-nums text-sm font-semibold mr-2 ${
                        tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '−'} {formatCurrency(tx.amount)}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === tx.id}
                      onClick={() => void handleSettle(tx)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
                    >
                      {tx.type === 'income' ? 'Receber' : 'Pagar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSnoozingTx(tx);
                        setNewDueDate(addDaysIso(todayIso(), 7));
                      }}
                      title="Reagendar vencimento"
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      <CalendarClock className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === tx.id}
                      onClick={() => void handleDismiss(tx.id)}
                      title="Dispensar alerta"
                      className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      <BellOff className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Reschedule Modal */}
      {snoozingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Reagendar vencimento
            </h3>
            <p className="text-xs text-slate-600">{snoozingTx.description}</p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nova data de vencimento
              </label>
              <input
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSnoozingTx(null)}
                className="px-4 py-2 text-sm text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === snoozingTx.id}
                onClick={() => void handleConfirmReschedule()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
              >
                Salvar nova data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
