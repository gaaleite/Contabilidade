import { Download, Printer, X } from 'lucide-react';
import type { CompanyProfile, Invoice } from '../types/accounting';
import {
  downloadFile,
  formatAccessKey,
  formatCurrency,
  formatDateBR,
} from '../utils/formatters';

interface DanfePreviewModalProps {
  invoice: Invoice | null;
  company: CompanyProfile | null;
  onClose: () => void;
}

export function DanfePreviewModal({
  invoice,
  company,
  onClose,
}: DanfePreviewModalProps) {
  if (!invoice) return null;

  const statusText =
    invoice.status === 'authorized'
      ? 'AUTORIZADA'
      : invoice.status === 'cancelled'
        ? 'CANCELADA'
        : 'RASCUNHO';

  const handleDownloadXml = () => {
    const itemsXml = invoice.items
      .map(
        (item, idx) => `
    <det nItem="${idx + 1}">
      <prod>
        <cProd>${item.code || idx + 1}</cProd>
        <xProd>${item.description.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</xProd>
        <qCom>${item.quantity.toFixed(2)}</qCom>
        <vUnCom>${item.unitPrice.toFixed(2)}</vUnCom>
        <vProd>${item.total.toFixed(2)}</vProd>
      </prod>
    </det>`
      )
      .join('');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<notaFiscal tipo="${invoice.type}" numero="${invoice.number}" serie="${invoice.series}" status="${invoice.status}">
  <chAcesso>${invoice.accessKey || ''}</chAcesso>
  <emitente>
    <CNPJ>${(company?.cnpj || '').replace(/\D/g, '')}</CNPJ>
    <xNome>${(company?.razaoSocial || 'Minha Empresa').replace(/&/g, '&amp;')}</xNome>
    <xLgr>${(company?.endereco || '').replace(/&/g, '&amp;')}</xLgr>
  </emitente>
  <destinatario>
    <doc>${invoice.customerDoc.replace(/\D/g, '')}</doc>
    <xNome>${invoice.customerName.replace(/&/g, '&amp;')}</xNome>
    <email>${invoice.customerEmail || ''}</email>
  </destinatario>
  <datas>
    <dhEmi>${invoice.issueDate}</dhEmi>
    <dVenc>${invoice.dueDate}</dVenc>
  </datas>${itemsXml}
  <totais>
    <vSubTotal>${invoice.subtotal.toFixed(2)}</vSubTotal>
    <vDesc>${invoice.discount.toFixed(2)}</vDesc>
    <vNF>${invoice.totalAmount.toFixed(2)}</vNF>
    <vLiq>${invoice.netAmount.toFixed(2)}</vLiq>
    <vISS>${(invoice.taxIss || 0).toFixed(2)}</vISS>
    <vDAS>${(invoice.estimatedDas || 0).toFixed(2)}</vDAS>
  </totais>
</notaFiscal>`;
    downloadFile(`${invoice.number}.xml`, xml, 'application/xml;charset=utf-8');
  };

  // Deterministic barcode visual generated from access key
  const barcodeSeed = (invoice.accessKey || invoice.number).replace(/\D/g, '').padEnd(44, '5');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between no-print bg-slate-50">
          <span className="font-display text-sm font-semibold text-slate-900">
            Visualização DANFE · {invoice.number}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadXml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar XML
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 overflow-y-auto print-surface text-slate-900 space-y-5">
          {/* Header block */}
          <div className="grid grid-cols-12 border border-slate-300">
            <div className="col-span-12 sm:col-span-5 p-4 border-b sm:border-b-0 sm:border-r border-slate-300 space-y-1">
              <p className="text-[11px] font-semibold text-slate-500">EMITENTE</p>
              <p className="font-display text-sm font-bold text-slate-900">
                {company?.razaoSocial || 'Sua Empresa Ltda'}
              </p>
              {company?.cnpj && (
                <p className="text-xs font-mono text-slate-700">CNPJ: {company.cnpj}</p>
              )}
              {company?.inscricaoMunicipal && (
                <p className="text-xs text-slate-600">
                  IM: {company.inscricaoMunicipal}
                </p>
              )}
              {company?.endereco && (
                <p className="text-xs text-slate-600">{company.endereco}</p>
              )}
              {company?.cidadeUf && (
                <p className="text-xs text-slate-600">{company.cidadeUf}</p>
              )}
            </div>

            <div className="col-span-12 sm:col-span-3 p-4 border-b sm:border-b-0 sm:border-r border-slate-300 text-center flex flex-col justify-center">
              <p className="font-display text-base font-bold">{invoice.type}</p>
              <p className="text-xs text-slate-600">Documento Auxiliar</p>
              <p className="font-mono text-sm font-semibold mt-2 tabular-nums">
                Nº {invoice.number}
              </p>
              <p className="text-xs text-slate-500">Série {invoice.series}</p>
              <p
                className={`text-xs font-semibold mt-2 ${
                  invoice.status === 'authorized'
                    ? 'text-emerald-700'
                    : invoice.status === 'cancelled'
                      ? 'text-red-700'
                      : 'text-amber-700'
                }`}
              >
                {statusText}
              </p>
            </div>

            <div className="col-span-12 sm:col-span-4 p-4 flex flex-col justify-between gap-2">
              <svg viewBox="0 0 220 38" className="w-full h-9" aria-hidden="true">
                {barcodeSeed.split('').map((digit, i) => {
                  const width = (Number(digit) % 3) + 1;
                  return (
                    <rect
                      key={i}
                      x={i * 4.9}
                      y="2"
                      width={width}
                      height="34"
                      fill="#0F172A"
                    />
                  );
                })}
              </svg>
              <div>
                <p className="text-[10px] font-semibold text-slate-500">
                  CHAVE DE ACESSO
                </p>
                <p className="font-mono text-[10px] text-slate-800 break-all leading-relaxed tabular-nums">
                  {formatAccessKey(invoice.accessKey)}
                </p>
              </div>
            </div>
          </div>

          {/* Recipient block */}
          <div className="border border-slate-300 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <p className="text-[10px] font-semibold text-slate-500">
                TOMADOR / DESTINATÁRIO
              </p>
              <p className="font-semibold text-slate-900 mt-0.5">
                {invoice.customerName}
              </p>
              {invoice.customerAddress && (
                <p className="text-slate-600">{invoice.customerAddress}</p>
              )}
              {invoice.customerEmail && (
                <p className="text-slate-500">{invoice.customerEmail}</p>
              )}
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-500">CNPJ / CPF</p>
              <p className="font-mono tabular-nums mt-0.5">{invoice.customerDoc}</p>
            </div>
            <div className="space-y-1">
              <div>
                <p className="text-[10px] font-semibold text-slate-500">EMISSÃO</p>
                <p className="font-mono tabular-nums">{formatDateBR(invoice.issueDate)}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-500">VENCIMENTO</p>
                <p className="font-mono tabular-nums">{formatDateBR(invoice.dueDate)}</p>
              </div>
            </div>
          </div>

          {/* Line items */}
          <div className="border border-slate-300 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-left text-[11px] font-semibold text-slate-700">
                  <th className="py-2 px-3">Código</th>
                  <th className="py-2 px-3">Descrição do item / serviço</th>
                  <th className="py-2 px-3 text-right">Qtd</th>
                  <th className="py-2 px-3 text-right">V. Unitário</th>
                  <th className="py-2 px-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.items.map((item, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{item.code || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-900">{item.description}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{item.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(item.unitPrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                      {formatCurrency(item.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tax & Total summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-300 divide-x divide-y sm:divide-y-0 divide-slate-300 text-xs font-mono tabular-nums">
            <div className="p-3">
              <p className="text-[10px] font-sans font-semibold text-slate-500">SUBTOTAL</p>
              <p className="mt-1">{formatCurrency(invoice.subtotal)}</p>
            </div>
            <div className="p-3">
              <p className="text-[10px] font-sans font-semibold text-slate-500">DESCONTO</p>
              <p className="mt-1">{formatCurrency(invoice.discount)}</p>
            </div>
            <div className="p-3">
              <p className="text-[10px] font-sans font-semibold text-slate-500">
                ISS / DAS EST.
              </p>
              <p className="mt-1">
                {formatCurrency(invoice.taxIss || 0)} · {formatCurrency(invoice.estimatedDas || 0)}
              </p>
            </div>
            <div className="p-3 bg-slate-50">
              <p className="text-[10px] font-sans font-semibold text-slate-500">TOTAL LÍQUIDO</p>
              <p className="mt-1 text-sm font-bold text-[#0F766E]">
                {formatCurrency(invoice.netAmount)}
              </p>
            </div>
          </div>

          {invoice.notes && (
            <div className="border border-slate-300 p-3 text-xs text-slate-700">
              <p className="text-[10px] font-semibold text-slate-500 mb-1">
                INFORMAÇÕES COMPLEMENTARES
              </p>
              <p>{invoice.notes}</p>
            </div>
          )}

          {invoice.status === 'cancelled' && invoice.cancelReason && (
            <div className="border border-red-300 bg-red-50 p-3 text-xs text-red-800">
              <p className="font-semibold">Motivo do cancelamento:</p>
              <p>{invoice.cancelReason}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
