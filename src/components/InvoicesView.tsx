import { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Download,
  Eye,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  BankAccount,
  CompanyProfile,
  Invoice,
  InvoiceStatus,
} from '../types/accounting';
import {
  authorizeDraftInvoice,
  cancelInvoice,
  deleteDraftInvoice,
} from '../services/firestoreService';
import {
  downloadCsv,
  formatCurrency,
  formatDateBR,
} from '../utils/formatters';
import { DanfePreviewModal } from './DanfePreviewModal';

interface InvoicesViewProps {
  uid: string;
  invoices: Invoice[];
  company: CompanyProfile | null;
  bankAccounts: BankAccount[];
  onNewInvoice: () => void;
}

export function InvoicesView({
  uid,
  invoices,
  company,
  bankAccounts,
  onNewInvoice,
}: InvoicesViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'NFSe' | 'NFe' | 'NFCe'>('all');
  const [previewInv, setPreviewInv] = useState<Invoice | null>(null);
  const [cancellingInv, setCancellingInv] = useState<Invoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
        if (typeFilter !== 'all' && inv.type !== typeFilter) return false;
        if (q) {
          const hay = `${inv.number} ${inv.customerName} ${inv.customerDoc}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }, [invoices, search, statusFilter, typeFilter]);

  const metrics = useMemo(() => {
    const authorized = invoices.filter((i) => i.status === 'authorized');
    const totalBilled = authorized.reduce((s, i) => s + i.totalAmount, 0);
    const totalTaxes = authorized.reduce(
      (s, i) => s + (i.estimatedDas || 0) + (i.taxIrrf || 0) + (i.taxPis || 0) + (i.taxCofins || 0) + (i.taxCsll || 0),
      0
    );
    const drafts = invoices.filter((i) => i.status === 'draft').length;
    const cancelled = invoices.filter((i) => i.status === 'cancelled').length;
    return {
      authorizedCount: authorized.length,
      totalBilled,
      totalTaxes,
      drafts,
      cancelled,
    };
  }, [invoices]);

  const handleAuthorize = async (inv: Invoice) => {
    setBusyId(inv.id);
    try {
      await authorizeDraftInvoice(
        uid,
        inv,
        company?.cnpj,
        true,
        bankAccounts[0]?.id || ''
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancellingInv) return;
    if (cancelReason.trim().length < 5) {
      setCancelError('Informe uma justificativa com pelo menos 5 caracteres.');
      return;
    }
    setBusyId(cancellingInv.id);
    setCancelError('');
    try {
      await cancelInvoice(uid, cancellingInv.id, cancelReason);
      setCancellingInv(null);
      setCancelReason('');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDraft = async (invId: string) => {
    setBusyId(invId);
    try {
      await deleteDraftInvoice(uid, invId);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'notas-fiscais.csv',
      ['Número', 'Tipo', 'Situação', 'Emissão', 'Vencimento', 'Cliente', 'CNPJ/CPF', 'Total Bruto', 'Líquido', 'ISS', 'DAS Estimado'],
      filtered.map((inv) => [
        inv.number,
        inv.type,
        inv.status === 'authorized' ? 'Autorizada' : inv.status === 'cancelled' ? 'Cancelada' : 'Rascunho',
        formatDateBR(inv.issueDate),
        formatDateBR(inv.dueDate),
        inv.customerName,
        inv.customerDoc,
        inv.totalAmount.toFixed(2).replace('.', ','),
        inv.netAmount.toFixed(2).replace('.', ','),
        (inv.taxIss || 0).toFixed(2).replace('.', ','),
        (inv.estimatedDas || 0).toFixed(2).replace('.', ','),
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total faturado (autorizadas)</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#0F766E] mt-1">
            {formatCurrency(metrics.totalBilled)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Notas autorizadas</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
            {metrics.authorizedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Impostos e retenções estim.</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
            {formatCurrency(metrics.totalTaxes)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Rascunhos · Canceladas</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
            {metrics.drafts} <span className="text-slate-400 font-normal">/</span> {metrics.cancelled}
          </p>
        </div>
      </div>

      {/* Invoices Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por número, cliente ou CNPJ..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'authorized', label: 'Autorizadas' },
                  { id: 'draft', label: 'Rascunhos' },
                  { id: 'cancelled', label: 'Canceladas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    statusFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="all">Todos os tipos</option>
              <option value="NFSe">NFS-e</option>
              <option value="NFe">NF-e</option>
              <option value="NFCe">NFC-e</option>
            </select>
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
              onClick={onNewInvoice}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Emitir nota fiscal
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">
                Nenhuma nota fiscal emitida
              </p>
              <p className="text-xs text-slate-500">
                Emita sua primeira NFS-e, NF-e ou NFC-e com cálculo automático de impostos.
              </p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Número</th>
                  <th className="py-2.5 px-4">Tipo</th>
                  <th className="py-2.5 px-4">Tomador / Cliente</th>
                  <th className="py-2.5 px-4">Emissão</th>
                  <th className="py-2.5 px-4">Vencimento</th>
                  <th className="py-2.5 px-4">Situação</th>
                  <th className="py-2.5 px-4 text-right">Valor</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {inv.number}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {inv.type}
                    </td>
                    <td className="py-3 px-4 min-w-[200px]">
                      <p className="font-medium text-slate-900">{inv.customerName}</p>
                      <p className="text-xs font-mono text-slate-500">{inv.customerDoc}</p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatDateBR(inv.issueDate)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatDateBR(inv.dueDate)}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          inv.status === 'authorized'
                            ? 'text-emerald-700 font-medium'
                            : inv.status === 'cancelled'
                              ? 'text-red-700 font-medium'
                              : 'text-amber-700 font-medium'
                        }
                      >
                        {inv.status === 'authorized'
                          ? 'Autorizada'
                          : inv.status === 'cancelled'
                            ? 'Cancelada'
                            : 'Rascunho'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(inv.totalAmount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewInv(inv)}
                          title="Visualizar DANFE / XML"
                          className="p-1.5 text-slate-500 hover:text-[#0F766E] hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {inv.status === 'draft' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === inv.id}
                              onClick={() => void handleAuthorize(inv)}
                              title="Autorizar nota e lançar no caixa"
                              className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === inv.id}
                              onClick={() => void handleDeleteDraft(inv.id)}
                              title="Excluir rascunho"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {inv.status === 'authorized' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingInv(inv);
                              setCancelReason('');
                              setCancelError('');
                            }}
                            title="Cancelar nota fiscal"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <DanfePreviewModal
        invoice={previewInv}
        company={company}
        onClose={() => setPreviewInv(null)}
      />

      {/* Cancel modal */}
      {cancellingInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Cancelar {cancellingInv.number}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              O cancelamento é definitivo e não poderá ser revertido. Informe a justificativa fiscal abaixo.
            </p>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ex.: Erro de preenchimento no valor dos serviços prestados."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-red-600 resize-none"
            />
            {cancelError && <p className="text-xs text-red-700">{cancelError}</p>}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancellingInv(null)}
                className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={busyId === cancellingInv.id}
                onClick={() => void handleConfirmCancel()}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {busyId === cancellingInv.id ? 'Cancelando...' : 'Confirmar cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
