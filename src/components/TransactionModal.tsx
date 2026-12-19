import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  COST_CENTERS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  transactionInputSchema,
  type BankAccount,
  type RecurrenceType,
  type Transaction,
  type TransactionStatus,
  type TransactionType,
} from '../types/accounting';
import { createTransaction, updateTransaction } from '../services/firestoreService';
import { todayIso } from '../utils/formatters';

interface TransactionModalProps {
  open: boolean;
  uid: string;
  bankAccounts: BankAccount[];
  editing?: Transaction | null;
  defaultType?: TransactionType;
  onClose: () => void;
}

export function TransactionModal({
  open,
  uid,
  bankAccounts,
  editing,
  defaultType = 'expense',
  onClose,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(defaultType);
  const [description, setDescription] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [costCenter, setCostCenter] = useState<string>('Geral');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(todayIso());
  const [paymentDate, setPaymentDate] = useState('');
  const [status, setStatus] = useState<TransactionStatus>('pending');
  const [bankAccountId, setBankAccountId] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [reconciled, setReconciled] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setType(editing.type);
      setDescription(editing.description);
      setCounterparty(editing.counterparty || '');
      setCategory(editing.category);
      setCostCenter(editing.costCenter || 'Geral');
      setAmount(String(editing.amount).replace('.', ','));
      setDueDate(editing.dueDate);
      setPaymentDate(editing.paymentDate || '');
      setStatus(editing.status);
      setBankAccountId(editing.bankAccountId || '');
      setRecurrence(editing.recurrence);
      setReconciled(editing.reconciled);
      setNotes(editing.notes || '');
    } else {
      setType(defaultType);
      setDescription('');
      setCounterparty('');
      setCategory(
        defaultType === 'income'
          ? INCOME_CATEGORIES[0]
          : defaultType === 'transfer'
            ? 'Transferência entre Contas'
            : EXPENSE_CATEGORIES[0]
      );
      setCostCenter('Geral');
      setAmount('');
      setDueDate(todayIso());
      setPaymentDate('');
      setStatus('pending');
      setBankAccountId(bankAccounts[0]?.id || '');
      setRecurrence('none');
      setReconciled(false);
      setNotes('');
    }
  }, [open, editing, defaultType, bankAccounts]);

  if (!open) return null;

  const categories =
    type === 'income'
      ? [...INCOME_CATEGORIES]
      : type === 'transfer'
        ? ['Transferência entre Contas']
        : [...EXPENSE_CATEGORIES];

  const handleTypeChange = (next: TransactionType) => {
    setType(next);
    if (next === 'income') {
      setCategory(INCOME_CATEGORIES[0]);
      if (status === 'paid') setStatus('received');
    } else if (next === 'expense') {
      setCategory(EXPENSE_CATEGORIES[0]);
      if (status === 'received') setStatus('paid');
    } else {
      setCategory('Transferência entre Contas');
    }
  };

  const handleStatusChange = (next: TransactionStatus) => {
    setStatus(next);
    if ((next === 'paid' || next === 'received') && !paymentDate) {
      setPaymentDate(todayIso());
    } else if (next === 'pending' || next === 'overdue') {
      setPaymentDate('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numericAmount = Number(
      amount.trim().replace(/\./g, '').replace(',', '.')
    );
    const parsed = transactionInputSchema.safeParse({
      type,
      description,
      counterparty,
      category,
      costCenter,
      amount: Number.isFinite(numericAmount) ? numericAmount : 0,
      dueDate,
      paymentDate: status === 'paid' || status === 'received' ? paymentDate || todayIso() : '',
      status,
      bankAccountId,
      recurrence,
      reconciled,
      notes,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Verifique os campos preenchidos.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateTransaction(uid, editing.id, {
          ...parsed.data,
          invoiceId: editing.invoiceId || '',
        });
      } else {
        await createTransaction(uid, {
          ...parsed.data,
          source: 'manual',
        });
      }
      onClose();
    } catch {
      setError('Não foi possível salvar o lançamento. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="tx-modal-title" className="font-display text-base font-semibold text-slate-900">
            {editing ? 'Editar lançamento' : 'Novo lançamento financeiro'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 overflow-y-auto space-y-4">
          {/* Type segmented control */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'income', label: 'Receita' },
                { id: 'expense', label: 'Despesa' },
                { id: 'transfer', label: 'Transferência' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleTypeChange(opt.id)}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  type === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descrição *
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Pagamento fornecedor, Mensalidade cliente..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Valor (R$) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vencimento *
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Categoria *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0F766E]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Situação *
              </label>
              <select
                value={status}
                onChange={(e) => handleStatusChange(e.target.value as TransactionStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0F766E]"
              >
                <option value="pending">Em aberto</option>
                <option value={type === 'income' ? 'received' : 'paid'}>
                  {type === 'income' ? 'Recebido' : 'Pago'}
                </option>
                <option value="overdue">Vencido</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Conta bancária
              </label>
              <select
                value={bankAccountId}
                onChange={(e) => setBankAccountId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0F766E]"
              >
                <option value="">Sem conta definida</option>
                {bankAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.bankName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Centro de custo
              </label>
              <select
                value={costCenter}
                onChange={(e) => setCostCenter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0F766E]"
              >
                {COST_CENTERS.map((cc) => (
                  <option key={cc} value={cc}>
                    {cc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cliente / Fornecedor
              </label>
              <input
                type="text"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                placeholder="Razão social ou nome"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Recorrência
              </label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0F766E]"
              >
                <option value="none">Única</option>
                <option value="monthly">Mensal</option>
                <option value="quarterly">Trimestral</option>
                <option value="yearly">Anual</option>
              </select>
            </div>

            {(status === 'paid' || status === 'received') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Data de liquidação
                </label>
                <input
                  type="date"
                  value={paymentDate || todayIso()}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            )}

            <div className="sm:col-span-2 flex items-center gap-2">
              <input
                id="tx-reconciled"
                type="checkbox"
                checked={reconciled}
                onChange={(e) => setReconciled(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <label htmlFor="tx-reconciled" className="text-xs text-slate-700">
                Lançamento conciliado com extrato bancário
              </label>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Observações
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes adicionais, número do documento ou contrato..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E] resize-none"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Registrar lançamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
