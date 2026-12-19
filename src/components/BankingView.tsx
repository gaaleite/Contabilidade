import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ALL_CATEGORIES,
  BRAZILIAN_BANKS,
  type AccountType,
  type BankAccount,
  type BankImportLog,
  type CategorizationRule,
  type RuleMatchType,
  type Transaction,
} from '../types/accounting';
import {
  commitBankImport,
  createBankAccount,
  createCategorizationRule,
  deleteBankAccount,
  deleteCategorizationRule,
  reconcileTransaction,
  toggleCategorizationRule,
  updateBankAccount,
} from '../services/firestoreService';
import {
  parseCsvStatement,
  parseOfxStatement,
  type ParsedBankEntry,
} from '../utils/bankParser';
import {
  formatCurrency,
  formatDateBR,
  isTransactionSettled,
} from '../utils/formatters';

interface BankingViewProps {
  uid: string;
  bankAccounts: BankAccount[];
  transactions: Transaction[];
  rules: CategorizationRule[];
  importLogs: BankImportLog[];
}

export function BankingView({
  uid,
  bankAccounts,
  transactions,
  rules,
  importLogs,
}: BankingViewProps) {
  const [tab, setTab] = useState<'accounts' | 'import' | 'reconcile' | 'rules'>('accounts');
  const [showAddBank, setShowAddBank] = useState(false);
  const [bankPreset, setBankPreset] = useState<string>(BRAZILIAN_BANKS[0].code);
  const [accountName, setAccountName] = useState('');
  const [agency, setAgency] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('corrente');
  const [initialBalance, setInitialBalance] = useState('0');
  const [savingBank, setSavingBank] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // Import OFX/CSV state
  const fileRef = useRef<HTMLInputElement>(null);
  const [importAccountId, setImportAccountId] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importFormat, setImportFormat] = useState<'OFX' | 'CSV'>('OFX');
  const [parsedEntries, setParsedEntries] = useState<ParsedBankEntry[]>([]);
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const [importSuccess, setImportSuccess] = useState('');

  // Categorization rules state
  const [newKeyword, setNewKeyword] = useState('');
  const [newMatchType, setNewMatchType] = useState<RuleMatchType>('expense');
  const [newCategory, setNewCategory] = useState<string>('Software & Cloud');

  const accountBalances = useMemo(() => {
    const map = new Map<string, number>();
    bankAccounts.forEach((acc) => {
      const delta = transactions.reduce((s, tx) => {
        if (tx.bankAccountId !== acc.id || !isTransactionSettled(tx)) return s;
        return tx.type === 'income' ? s + tx.amount : tx.type === 'expense' ? s - tx.amount : s;
      }, 0);
      map.set(acc.id, acc.initialBalance + delta);
    });
    return map;
  }, [bankAccounts, transactions]);

  const unreconciled = useMemo(
    () =>
      transactions
        .filter((t) => !t.reconciled)
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
    [transactions]
  );

  const handleAddBank = async (e: React.FormEvent) => {
    e.preventDefault();
    const preset = BRAZILIAN_BANKS.find((b) => b.code === bankPreset) || BRAZILIAN_BANKS[0];
    setSavingBank(true);
    try {
      await createBankAccount(uid, {
        name: accountName.trim() || preset.name,
        bankName: preset.name,
        bankCode: preset.code,
        agency,
        accountNumber,
        accountType,
        initialBalance: Number(initialBalance.replace(/\./g, '').replace(',', '.')) || 0,
        connectionStatus: preset.code === '000' ? 'manual' : 'connected',
        color: preset.color,
      });
      setShowAddBank(false);
      setAccountName('');
      setAgency('');
      setAccountNumber('');
      setInitialBalance('0');
    } finally {
      setSavingBank(false);
    }
  };

  const handleSyncTimestamp = async (acc: BankAccount) => {
    setSyncingId(acc.id);
    try {
      await updateBankAccount(uid, acc.id, {
        lastSyncAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        connectionStatus: acc.accountType === 'caixa' ? 'manual' : 'connected',
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError('');
    setImportSuccess('');
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.toLowerCase();
    const isOfx = ext.endsWith('.ofx') || ext.endsWith('.qfx');
    const isCsv = ext.endsWith('.csv') || ext.endsWith('.txt');
    if (!isOfx && !isCsv) {
      setImportError('Selecione um arquivo válido nos formatos .OFX ou .CSV.');
      return;
    }

    try {
      const content = await file.text();
      const format = isOfx ? 'OFX' : 'CSV';
      const parsed = isOfx
        ? parseOfxStatement(content, rules, transactions)
        : parseCsvStatement(content, rules, transactions);
      if (parsed.length === 0) {
        setImportError(
          'Não encontramos lançamentos válidos nesse arquivo. Verifique se possui colunas Data, Valor e Descrição (CSV) ou blocos STMTTRN (OFX).'
        );
        return;
      }
      setImportFormat(format);
      setImportFileName(file.name);
      setParsedEntries(parsed);
      if (!importAccountId && bankAccounts[0]) {
        setImportAccountId(bankAccounts[0].id);
      }
    } catch {
      setImportError('Falha ao ler o arquivo de extrato.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleCommitImport = async () => {
    const targetAccId = importAccountId || bankAccounts[0]?.id;
    if (!targetAccId) {
      setImportError('Cadastre ao menos uma conta bancária antes de importar o extrato.');
      return;
    }
    const newEntries = parsedEntries.filter((e) => !e.isDuplicate);
    const skipped = parsedEntries.length - newEntries.length;
    if (newEntries.length === 0) {
      setImportError('Todos os lançamentos deste arquivo já existem no sistema (duplicidades).');
      return;
    }
    setImporting(true);
    setImportError('');
    try {
      await commitBankImport(
        uid,
        targetAccId,
        importFileName,
        importFormat,
        newEntries,
        skipped
      );
      setImportSuccess(
        `${newEntries.length} lançamento(s) importado(s) e conciliado(s). ${skipped} duplicidade(s) ignorada(s).`
      );
      setParsedEntries([]);
      setImportFileName('');
    } catch {
      setImportError('Erro ao salvar lançamentos importados.');
    } finally {
      setImporting(false);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newKeyword.trim().length < 2) return;
    await createCategorizationRule(uid, {
      keyword: newKeyword.trim(),
      matchType: newMatchType,
      category: newCategory,
    });
    setNewKeyword('');
  };

  const handleReconcileSingle = async (tx: Transaction) => {
    await reconcileTransaction(
      uid,
      tx.id,
      tx.bankAccountId || bankAccounts[0]?.id || '',
      tx.category,
      tx.externalRef
    );
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'accounts', label: `Contas (${bankAccounts.length})` },
              { id: 'import', label: 'Importar OFX / CSV' },
              { id: 'reconcile', label: `Conciliação (${unreconciled.length})` },
              { id: 'rules', label: `Regras (${rules.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowAddBank(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Adicionar conta
        </button>
      </div>

      {/* Tab 1: Accounts */}
      {tab === 'accounts' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs text-slate-600 leading-relaxed">
            <strong className="text-slate-900">Sobre integração bancária automática:</strong>{' '}
            o ContábilClaro oferece importação real de extratos <span className="font-mono">.OFX</span> e <span className="font-mono">.CSV</span> com detecção automática de duplicidades e regras de categorização. Para sincronização automática via API Open Finance Brasil (tempo real sem upload), é necessário vincular credenciais institucionais (ex.: Pluggy ou Belvo) no servidor.
          </div>

          {bankAccounts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-12 px-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800">
                Nenhuma conta bancária cadastrada
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Adicione suas contas PJ (Nubank, Itaú, Inter, Banco do Brasil, Cora...) ou caixa físico para consolidar o saldo real.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {bankAccounts.map((acc) => {
                const bal = accountBalances.get(acc.id) ?? acc.initialBalance;
                return (
                  <div
                    key={acc.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-slate-500">{acc.bankName}</p>
                          <h3 className="font-display text-base font-semibold text-slate-900">
                            {acc.name}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => void deleteBankAccount(uid, acc.id)}
                          title="Remover conta"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs font-mono text-slate-500">
                        {acc.agency ? `Ag. ${acc.agency} · ` : ''}
                        {acc.accountNumber ? `Cc. ${acc.accountNumber}` : acc.accountType}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Saldo atual consolidado</p>
                      <p
                        className={`font-mono tabular-nums text-2xl font-semibold mt-0.5 ${
                          bal >= 0 ? 'text-slate-900' : 'text-red-700'
                        }`}
                      >
                        {formatCurrency(bal)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                      <span className="text-slate-500">
                        {acc.lastSyncAt
                          ? `Atualizado: ${acc.lastSyncAt.slice(0, 10)}`
                          : 'Aguardando extrato'}
                      </span>
                      <button
                        type="button"
                        disabled={syncingId === acc.id}
                        onClick={() => void handleSyncTimestamp(acc)}
                        className="inline-flex items-center gap-1 font-medium text-[#0F766E] hover:text-[#115E59] cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingId === acc.id ? 'animate-spin' : ''}`}
                        />
                        Atualizar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Import History */}
          {importLogs.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Histórico de importações
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="pb-2 pr-3">Arquivo</th>
                      <th className="pb-2 pr-3">Formato</th>
                      <th className="pb-2 pr-3 text-right">Importados</th>
                      <th className="pb-2 pr-3 text-right">Categorizados auto.</th>
                      <th className="pb-2 text-right">Duplicidades ignoradas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {importLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-3 font-sans text-slate-900">{log.fileName}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{log.format}</td>
                        <td className="py-2.5 pr-3 text-right text-emerald-700 font-medium">
                          {log.importedCount}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-slate-700">
                          {log.autoCategorizedCount}
                        </td>
                        <td className="py-2.5 text-right text-slate-500">
                          {log.skippedDuplicates}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Tab 2: Import OFX / CSV */}
      {tab === 'import' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Importar extrato bancário (.OFX ou .CSV)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              O sistema lê os lançamentos no seu navegador, aplica suas regras de categorização e bloqueia duplicidades antes de gravar.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Conta de destino
              </label>
              <select
                value={importAccountId || bankAccounts[0]?.id || ''}
                onChange={(e) => setImportAccountId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {bankAccounts.length === 0 && (
                  <option value="">Cadastre uma conta primeiro</option>
                )}
                {bankAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.bankName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept=".ofx,.qfx,.csv,.txt"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-[#0F766E] border border-dashed border-[#0F766E]/60 bg-[#0F766E]/5 hover:bg-[#0F766E]/10 rounded-lg cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Selecionar arquivo OFX ou CSV
              </button>
            </div>
          </div>

          {importError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {importError}
            </p>
          )}
          {importSuccess && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {importSuccess}
            </p>
          )}

          {parsedEntries.length > 0 && (
            <div className="space-y-4 border-t border-slate-200 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  Arquivo: <strong className="text-slate-900">{importFileName}</strong> ·{' '}
                  {parsedEntries.filter((e) => !e.isDuplicate).length} novo(s) ·{' '}
                  {parsedEntries.filter((e) => e.isDuplicate).length} duplicidade(s)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setParsedEntries([]);
                      setImportFileName('');
                    }}
                    className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => void handleCommitImport()}
                    className="px-4 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg disabled:opacity-60 cursor-pointer"
                  >
                    {importing ? 'Importando...' : 'Confirmar importação'}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-left text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Data</th>
                      <th className="py-2 px-3">Descrição</th>
                      <th className="py-2 px-3">Categoria</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedEntries.map((entry, idx) => (
                      <tr key={entry.externalRef + idx} className={entry.isDuplicate ? 'opacity-50' : ''}>
                        <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                          {formatDateBR(entry.date)}
                        </td>
                        <td className="py-2 px-3 text-slate-900 max-w-[260px] truncate">
                          {entry.description}
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={entry.category}
                            disabled={entry.isDuplicate}
                            onChange={(e) =>
                              setParsedEntries((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, category: e.target.value } : it
                                )
                              )
                            }
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            {ALL_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {entry.isDuplicate ? (
                            <span className="text-slate-500">Duplicado</span>
                          ) : entry.autoCategorized ? (
                            <span className="text-[#0F766E] font-medium">Categorizado auto.</span>
                          ) : (
                            <span className="text-slate-600">Pronto</span>
                          )}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                            entry.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {entry.type === 'income' ? '+' : '−'} {formatCurrency(entry.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Reconciliation Queue */}
      {tab === 'reconcile' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Conciliação bancária pendente
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Confirme os lançamentos já conferidos no extrato do seu banco.
            </p>
          </div>
          {unreconciled.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 mx-auto" />
              <p className="text-sm font-medium text-slate-800">
                Todos os lançamentos estão conciliados
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Vencimento</th>
                    <th className="py-2.5 px-4">Descrição</th>
                    <th className="py-2.5 px-4">Categoria</th>
                    <th className="py-2.5 px-4 text-right">Valor</th>
                    <th className="py-2.5 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unreconciled.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatDateBR(tx.dueDate)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{tx.description}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{tx.category}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '−'} {formatCurrency(tx.amount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleReconcileSingle(tx)}
                          className="px-3 py-1.5 text-xs font-medium text-[#0F766E] border border-[#0F766E]/30 hover:bg-[#0F766E]/10 rounded-lg cursor-pointer"
                        >
                          Conciliar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 4: Categorization Rules */}
      {tab === 'rules' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Regras de categorização automática
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sempre que um lançamento importado contiver a palavra-chave, a categoria correspondente será preenchida automaticamente.
            </p>
          </div>

          <form onSubmit={(e) => void handleAddRule(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Palavra-chave no extrato
              </label>
              <input
                type="text"
                required
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                placeholder="Ex.: AWS, Meta Ads, DAS..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Aplicar em
              </label>
              <select
                value={newMatchType}
                onChange={(e) => setNewMatchType(e.target.value as RuleMatchType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="expense">Saídas</option>
                <option value="income">Entradas</option>
                <option value="any">Qualquer</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Categoria
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {ALL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
              >
                Criar regra
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
            {rules.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhuma regra personalizada criada ainda.
              </p>
            ) : (
              rules.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      "{r.keyword}"
                    </span>
                    <span className="text-slate-400 mx-2">→</span>
                    <span className="text-slate-700">{r.category}</span>
                    <span className="text-xs text-slate-500 ml-2">
                      ({r.matchType === 'income' ? 'Entradas' : r.matchType === 'expense' ? 'Saídas' : 'Ambos'})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void toggleCategorizationRule(uid, r.id, !r.active)}
                      className={`text-xs font-medium cursor-pointer ${
                        r.active ? 'text-[#0F766E]' : 'text-slate-400'
                      }`}
                    >
                      {r.active ? 'Ativa' : 'Pausada'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteCategorizationRule(uid, r.id)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label="Remover regra"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Add Bank Modal */}
      {showAddBank && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Nova conta bancária
              </h3>
              <button
                type="button"
                onClick={() => setShowAddBank(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAddBank(e)} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Instituição bancária
                </label>
                <select
                  value={bankPreset}
                  onChange={(e) => setBankPreset(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {BRAZILIAN_BANKS.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.code !== '000' ? `${b.code} — ` : ''}{b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Apelido da conta
                </label>
                <input
                  type="text"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="Ex.: Conta PJ Principal"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Agência
                  </label>
                  <input
                    type="text"
                    value={agency}
                    onChange={(e) => setAgency(e.target.value)}
                    placeholder="0001"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Número da conta
                  </label>
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="123456-7"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo de conta
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as AccountType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="corrente">Corrente</option>
                    <option value="pagamento">Pagamento</option>
                    <option value="poupanca">Poupança</option>
                    <option value="caixa">Caixa físico</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Saldo inicial (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={initialBalance}
                    onChange={(e) => setInitialBalance(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddBank(false)}
                  className="px-4 py-2 text-sm text-slate-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingBank}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {savingBank ? 'Salvando...' : 'Salvar conta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
