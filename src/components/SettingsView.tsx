import React, { useEffect, useState } from 'react';
import { CheckCircle2, Database, Download, Save } from 'lucide-react';
import {
  companyProfileInputSchema,
  type BankAccount,
  type CategorizationRule,
  type CompanyProfile,
  type Invoice,
  type TaxRegime,
  type Transaction,
} from '../types/accounting';
import { saveCompanyProfile } from '../services/firestoreService';
import { downloadFile, formatCpfCnpj, todayIso } from '../utils/formatters';

interface SettingsViewProps {
  uid: string;
  userEmail: string;
  company: CompanyProfile | null;
  transactions: Transaction[];
  invoices: Invoice[];
  bankAccounts: BankAccount[];
  rules: CategorizationRule[];
  onLoadDemo: () => Promise<void>;
  seedingDemo: boolean;
}

export function SettingsView({
  uid,
  userEmail,
  company,
  transactions,
  invoices,
  bankAccounts,
  rules,
  onLoadDemo,
  seedingDemo,
}: SettingsViewProps) {
  const [razaoSocial, setRazaoSocial] = useState('');
  const [nomeFantasia, setNomeFantasia] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [inscricaoMunicipal, setInscricaoMunicipal] = useState('');
  const [inscricaoEstadual, setInscricaoEstadual] = useState('');
  const [regimeTributario, setRegimeTributario] = useState<TaxRegime>('simples_nacional');
  const [aliquotaSimples, setAliquotaSimples] = useState('6.5');
  const [emailFiscal, setEmailFiscal] = useState(userEmail);
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [cidadeUf, setCidadeUf] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('NFS');
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState('1');
  const [alertDaysBefore, setAlertDaysBefore] = useState('7');
  const [notifyOverdue, setNotifyOverdue] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!company) return;
    setRazaoSocial(company.razaoSocial || '');
    setNomeFantasia(company.nomeFantasia || '');
    setCnpj(company.cnpj || '');
    setInscricaoMunicipal(company.inscricaoMunicipal || '');
    setInscricaoEstadual(company.inscricaoEstadual || '');
    setRegimeTributario(company.regimeTributario || 'simples_nacional');
    setAliquotaSimples(String(company.aliquotaSimples ?? 6.5));
    setEmailFiscal(company.emailFiscal || userEmail);
    setTelefone(company.telefone || '');
    setEndereco(company.endereco || '');
    setCidadeUf(company.cidadeUf || '');
    setInvoicePrefix(company.invoicePrefix || 'NFS');
    setNextInvoiceNumber(String(company.nextInvoiceNumber ?? 1));
    setAlertDaysBefore(String(company.alertDaysBefore ?? 7));
    setNotifyOverdue(company.notifyOverdue ?? true);
  }, [company, userEmail]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setErrorMsg('');

    const parsed = companyProfileInputSchema.safeParse({
      razaoSocial,
      nomeFantasia,
      cnpj,
      inscricaoMunicipal,
      inscricaoEstadual,
      regimeTributario,
      aliquotaSimples: Number(aliquotaSimples.replace(',', '.')) || 0,
      emailFiscal,
      telefone,
      endereco,
      cidadeUf,
      invoicePrefix,
      nextInvoiceNumber: Math.max(1, Math.floor(Number(nextInvoiceNumber) || 1)),
      alertDaysBefore: Math.max(0, Math.floor(Number(alertDaysBefore) || 0)),
      notifyOverdue,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Revise os campos do formulário.');
      return;
    }

    setSaving(true);
    try {
      await saveCompanyProfile(uid, company, parsed.data);
      setSavedMsg('Configurações fiscais salvas com sucesso.');
    } catch {
      setErrorMsg('Não foi possível salvar as configurações.');
    } finally {
      setSaving(false);
    }
  };

  const handleBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      company,
      bankAccounts,
      transactions,
      invoices,
      categorizationRules: rules,
    };
    downloadFile(
      `backup-contabilclaro-${todayIso()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Dados fiscais da empresa
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Essas informações aparecem no cabeçalho da DANFE, no XML das notas fiscais e nos relatórios DRE.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Razão Social *
            </label>
            <input
              type="text"
              required
              value={razaoSocial}
              onChange={(e) => setRazaoSocial(e.target.value)}
              placeholder="Ex.: Sua Empresa Soluções Ltda"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nome Fantasia
            </label>
            <input
              type="text"
              value={nomeFantasia}
              onChange={(e) => setNomeFantasia(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              CNPJ
            </label>
            <input
              type="text"
              value={cnpj}
              onChange={(e) => setCnpj(formatCpfCnpj(e.target.value))}
              placeholder="00.000.000/0001-00"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Regime Tributário
            </label>
            <select
              value={regimeTributario}
              onChange={(e) => setRegimeTributario(e.target.value as TaxRegime)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="mei">MEI</option>
              <option value="simples_nacional">Simples Nacional</option>
              <option value="lucro_presumido">Lucro Presumido</option>
              <option value="lucro_real">Lucro Real</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Alíquota efetiva estimada (%)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={aliquotaSimples}
              onChange={(e) => setAliquotaSimples(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Inscrição Municipal
            </label>
            <input
              type="text"
              value={inscricaoMunicipal}
              onChange={(e) => setInscricaoMunicipal(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Inscrição Estadual
            </label>
            <input
              type="text"
              value={inscricaoEstadual}
              onChange={(e) => setInscricaoEstadual(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              E-mail fiscal
            </label>
            <input
              type="email"
              value={emailFiscal}
              onChange={(e) => setEmailFiscal(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Telefone
            </label>
            <input
              type="text"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="(11) 99999-0000"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Endereço completo
            </label>
            <input
              type="text"
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cidade / UF
            </label>
            <input
              type="text"
              value={cidadeUf}
              onChange={(e) => setCidadeUf(e.target.value)}
              placeholder="São Paulo / SP"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Prefixo da NF
            </label>
            <input
              type="text"
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Próximo número
            </label>
            <input
              type="number"
              min="1"
              value={nextInvoiceNumber}
              onChange={(e) => setNextInvoiceNumber(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Alertar antes (dias)
            </label>
            <input
              type="number"
              min="0"
              max="90"
              value={alertDaysBefore}
              onChange={(e) => setAlertDaysBefore(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-3 flex items-center gap-2">
            <input
              id="notify-overdue"
              type="checkbox"
              checked={notifyOverdue}
              onChange={(e) => setNotifyOverdue(e.target.checked)}
              className="rounded border-slate-300 text-[#0F766E]"
            />
            <label htmlFor="notify-overdue" className="text-xs text-slate-700">
              Destacar contas vencidas na barra lateral e no painel inicial
            </label>
          </div>
        </div>

        {errorMsg && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {errorMsg}
          </p>
        )}
        {savedMsg && (
          <p className="text-xs text-emerald-800 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {savedMsg}
          </p>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Salvando...' : 'Salvar configurações'}
          </button>
        </div>
      </form>

      {/* Data Utilities */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900">
          Backup e dados de exemplo
        </h3>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Exportar backup completo (.JSON)
          </button>
          {!company?.demoSeeded && (
            <button
              type="button"
              disabled={seedingDemo}
              onClick={() => void onLoadDemo()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F766E] border border-[#0F766E]/30 hover:bg-[#0F766E]/10 rounded-lg disabled:opacity-60 cursor-pointer"
            >
              <Database className="w-4 h-4" />
              {seedingDemo ? 'Carregando...' : 'Carregar dados de demonstração'}
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          O botão de demonstração carrega contas bancárias, notas fiscais e lançamentos fictícios uma única vez para avaliação do sistema.
        </p>
      </section>
    </div>
  );
}
