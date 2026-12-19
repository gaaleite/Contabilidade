import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  BankAccount,
  CompanyProfile,
  InvoiceItem,
  InvoiceType,
} from '../types/accounting';
import { createInvoice } from '../services/firestoreService';
import {
  addDaysIso,
  formatCpfCnpj,
  formatCurrency,
  todayIso,
} from '../utils/formatters';

interface InvoiceModalProps {
  open: boolean;
  uid: string;
  company: CompanyProfile | null;
  bankAccounts: BankAccount[];
  onClose: () => void;
}

export function InvoiceModal({
  open,
  uid,
  company,
  bankAccounts,
  onClose,
}: InvoiceModalProps) {
  const [type, setType] = useState<InvoiceType>('NFSe');
  const [customerName, setCustomerName] = useState('');
  const [customerDoc, setCustomerDoc] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(todayIso(), 15));
  const [discount, setDiscount] = useState('0');
  const [issRate, setIssRate] = useState('3');
  const [retainIrrf, setRetainIrrf] = useState(false);
  const [retainPcc, setRetainPcc] = useState(false);
  const [createReceivable, setCreateReceivable] = useState(true);
  const [bankAccountId, setBankAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<InvoiceItem[]>([
    { description: '', code: '01.01', quantity: 1, unitPrice: 0, total: 0 },
  ]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setType('NFSe');
    setCustomerName('');
    setCustomerDoc('');
    setCustomerEmail('');
    setCustomerAddress('');
    setIssueDate(todayIso());
    setDueDate(addDaysIso(todayIso(), 15));
    setDiscount('0');
    setIssRate('3');
    setRetainIrrf(false);
    setRetainPcc(false);
    setCreateReceivable(true);
    setBankAccountId(bankAccounts[0]?.id || '');
    setNotes('');
    setItems([
      { description: '', code: '01.01', quantity: 1, unitPrice: 0, total: 0 },
    ]);
  }, [open, bankAccounts]);

  const totals = useMemo(() => {
    const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    const discVal = Math.max(
      0,
      Math.min(subtotal, Number(discount.replace(',', '.')) || 0)
    );
    const totalAmount = Math.max(0, subtotal - discVal);
    const iss =
      type === 'NFSe'
        ? totalAmount * (Math.max(0, Number(issRate.replace(',', '.')) || 0) / 100)
        : 0;
    const taxIrrf = retainIrrf ? totalAmount * 0.015 : 0;
    const taxPis = retainPcc ? totalAmount * 0.0065 : 0;
    const taxCofins = retainPcc ? totalAmount * 0.03 : 0;
    const taxCsll = retainPcc ? totalAmount * 0.01 : 0;
    const retained = taxIrrf + taxPis + taxCofins + taxCsll;
    const simplesRate = company?.aliquotaSimples ?? 6.5;
    const estimatedDas =
      company?.regimeTributario === 'mei'
        ? 0
        : totalAmount * (simplesRate / 100);
    const netAmount = Math.max(0, totalAmount - retained);
    return {
      subtotal,
      discVal,
      totalAmount,
      iss,
      taxIrrf,
      taxPis,
      taxCofins,
      taxCsll,
      retained,
      estimatedDas,
      netAmount,
    };
  }, [items, discount, issRate, retainIrrf, retainPcc, type, company]);

  if (!open) return null;

  const prefix =
    type === 'NFSe'
      ? company?.invoicePrefix || 'NFS'
      : type === 'NFe'
        ? 'NFE'
        : 'NFC';
  const nextNum = company?.nextInvoiceNumber ?? 1;
  const formattedNumber = `${prefix}-${String(nextNum).padStart(6, '0')}`;

  const updateItem = (
    idx: number,
    patch: Partial<InvoiceItem>
  ) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        next.total = Math.round(next.quantity * next.unitPrice * 100) / 100;
        return next;
      })
    );
  };

  const addItem = () => {
    if (items.length >= 15) return;
    setItems((prev) => [
      ...prev,
      { description: '', code: '01.01', quantity: 1, unitPrice: 0, total: 0 },
    ]);
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (status: 'draft' | 'authorized') => {
    setError('');
    if (customerName.trim().length < 2) {
      setError('Informe a razão social ou nome do tomador/cliente.');
      return;
    }
    const cleanDoc = customerDoc.replace(/\D/g, '');
    if (cleanDoc.length < 11) {
      setError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
      return;
    }
    const validItems = items.filter(
      (i) => i.description.trim().length >= 2 && i.quantity > 0 && i.unitPrice > 0
    );
    if (validItems.length === 0) {
      setError('Adicione ao menos um item ou serviço com descrição e valor.');
      return;
    }

    setSaving(true);
    try {
      await createInvoice(uid, {
        number: formattedNumber,
        series: '1',
        type,
        status,
        customerName,
        customerDoc: formatCpfCnpj(cleanDoc),
        customerEmail,
        customerAddress,
        issueDate,
        dueDate,
        items: validItems,
        subtotal: totals.subtotal,
        discount: totals.discVal,
        taxIss: totals.iss,
        taxPis: totals.taxPis,
        taxCofins: totals.taxCofins,
        taxIrrf: totals.taxIrrf,
        taxCsll: totals.taxCsll,
        estimatedDas: totals.estimatedDas,
        totalAmount: totals.totalAmount,
        netAmount: totals.netAmount,
        notes,
        companyCnpj: company?.cnpj,
        createReceivable: status === 'authorized' && createReceivable,
        bankAccountId,
        nextSequenceNumber: nextNum + 1,
        hasExistingProfile: Boolean(company),
      });
      onClose();
    } catch {
      setError('Erro ao emitir a nota fiscal. Verifique os dados e tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inv-modal-title"
        className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="inv-modal-title" className="font-display text-base font-semibold text-slate-900">
              Emitir Nota Fiscal
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              Próxima numeração: {formattedNumber} · Série 1
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Document type */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg max-w-md">
            {(
              [
                { id: 'NFSe', label: 'NFS-e (Serviço)' },
                { id: 'NFe', label: 'NF-e (Produto)' },
                { id: 'NFCe', label: 'NFC-e (Varejo)' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setType(t.id)}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  type === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Customer fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tomador / Cliente (Razão Social ou Nome) *
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ex.: Grupo Horizonte S.A."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                CNPJ ou CPF *
              </label>
              <input
                type="text"
                value={customerDoc}
                onChange={(e) => setCustomerDoc(formatCpfCnpj(e.target.value))}
                placeholder="00.000.000/0001-00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                E-mail para envio
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="financeiro@cliente.com.br"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Endereço fiscal
              </label>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Rua, nº — Cidade/UF"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data de emissão
              </label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vencimento do recebimento
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>

          {/* Items table */}
          <div className="space-y-3 border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Itens e serviços ({items.length}/15)
              </h3>
              <button
                type="button"
                onClick={addItem}
                disabled={items.length >= 15}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:text-[#115E59] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar item
              </button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center"
                >
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) =>
                      updateItem(idx, { description: e.target.value })
                    }
                    placeholder="Descrição do serviço ou produto"
                    className="col-span-12 sm:col-span-5 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                  <input
                    type="text"
                    value={item.code}
                    onChange={(e) => updateItem(idx, { code: e.target.value })}
                    placeholder={type === 'NFSe' ? 'LC 116' : 'NCM'}
                    className="col-span-3 sm:col-span-2 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={item.quantity}
                    onChange={(e) =>
                      updateItem(idx, { quantity: Math.max(0, Number(e.target.value) || 0) })
                    }
                    placeholder="Qtd"
                    className="col-span-3 sm:col-span-1 px-2 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.unitPrice || ''}
                    onChange={(e) =>
                      updateItem(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                    }
                    placeholder="Unit. R$"
                    className="col-span-4 sm:col-span-2 px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                  <div className="col-span-2 flex items-center justify-end gap-1.5 font-mono tabular-nums text-xs text-slate-800">
                    <span className="truncate">{formatCurrency(item.total)}</span>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      disabled={items.length <= 1}
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      aria-label="Remover item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Taxes & financial integration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-slate-200 pt-5">
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Impostos e integração
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Desconto (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                {type === 'NFSe' && (
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Alíquota ISS (%)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={issRate}
                      onChange={(e) => setIssRate(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={retainIrrf}
                    onChange={(e) => setRetainIrrf(e.target.checked)}
                    className="rounded border-slate-300 text-[#0F766E]"
                  />
                  Reter IRRF na fonte (1,5%)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={retainPcc}
                    onChange={(e) => setRetainPcc(e.target.checked)}
                    className="rounded border-slate-300 text-[#0F766E]"
                  />
                  Reter PIS/COFINS/CSLL (4,65%)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createReceivable}
                    onChange={(e) => setCreateReceivable(e.target.checked)}
                    className="rounded border-slate-300 text-[#0F766E]"
                  />
                  Gerar conta a receber no Fluxo de Caixa automaticamente
                </label>
              </div>

              {createReceivable && bankAccounts.length > 0 && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Conta prevista para recebimento
                  </label>
                  <select
                    value={bankAccountId}
                    onChange={(e) => setBankAccountId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Sem conta definida</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.bankName})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs font-mono tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">Subtotal</span>
                <span>{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">Desconto</span>
                <span>− {formatCurrency(totals.discVal)}</span>
              </div>
              <div className="flex justify-between text-slate-900 font-semibold border-t border-slate-200 pt-2">
                <span className="font-sans">Valor total da nota</span>
                <span>{formatCurrency(totals.totalAmount)}</span>
              </div>
              {type === 'NFSe' && (
                <div className="flex justify-between text-slate-500">
                  <span className="font-sans">ISS destacado ({issRate}%)</span>
                  <span>{formatCurrency(totals.iss)}</span>
                </div>
              )}
              {totals.retained > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span className="font-sans">Retenções na fonte</span>
                  <span>− {formatCurrency(totals.retained)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-500">
                <span className="font-sans">
                  DAS estimado ({company?.aliquotaSimples ?? 6.5}%)
                </span>
                <span>{formatCurrency(totals.estimatedDas)}</span>
              </div>
              <div className="flex justify-between text-[#0F766E] text-sm font-semibold border-t border-slate-200 pt-2">
                <span className="font-sans">Valor líquido a receber</span>
                <span>{formatCurrency(totals.netAmount)}</span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Informações complementares / dados bancários
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Pagamento via Pix CNPJ ou boleto bancário..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E] resize-none"
            />
          </div>

          <p className="text-[11px] text-slate-500">
            Nota: a transmissão eletrônica direta para SEFAZ/Prefeitura requer certificado digital A1/A3 em ambiente de produção. Aqui você emite o registro fiscal completo com chave de acesso, prévia DANFE para impressão e exportação XML.
          </p>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('draft')}
            className="px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg disabled:opacity-60 cursor-pointer"
          >
            Salvar rascunho
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('authorized')}
            className="px-5 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Emitindo...' : 'Emitir e autorizar'}
          </button>
        </div>
      </div>
    </div>
  );
}
