import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  TAX_REGIME_LABELS,
  type CompanyProfile,
  type Invoice,
  type Transaction,
} from '../types/accounting';
import {
  downloadCsv,
  formatCurrency,
  formatCurrencyCompact,
  formatMonthShortBR,
  formatPercent,
  isTransactionSettled,
} from '../utils/formatters';

interface ReportsViewProps {
  transactions: Transaction[];
  invoices: Invoice[];
  company: CompanyProfile | null;
}

type ReportTab = 'dre' | 'cashflow' | 'categories' | 'taxes';

export function ReportsView({
  transactions,
  invoices,
  company,
}: ReportsViewProps) {
  const [tab, setTab] = useState<ReportTab>('dre');
  const [yearFilter, setYearFilter] = useState<string>(String(new Date().getFullYear()));

  const availableYears = useMemo(() => {
    const set = new Set<string>([String(new Date().getFullYear())]);
    transactions.forEach((t) => set.add(t.dueDate.slice(0, 4)));
    invoices.forEach((i) => set.add(i.issueDate.slice(0, 4)));
    return Array.from(set).sort().reverse();
  }, [transactions, invoices]);

  const yearTxs = useMemo(
    () => transactions.filter((t) => t.dueDate.startsWith(yearFilter)),
    [transactions, yearFilter]
  );

  const months = useMemo(() => {
    const set = new Set<string>();
    yearTxs.forEach((t) => set.add(t.dueDate.slice(0, 7)));
    if (set.size === 0) {
      set.add(`${yearFilter}-${String(new Date().getMonth() + 1).padStart(2, '0')}`);
    }
    return Array.from(set).sort();
  }, [yearTxs, yearFilter]);

  // DRE Calculation
  const dre = useMemo(() => {
    const sumBy = (pred: (t: Transaction) => boolean) => {
      const total = yearTxs.filter(pred).reduce((s, t) => s + t.amount, 0);
      const byMonth = months.map((m) =>
        yearTxs
          .filter((t) => t.dueDate.startsWith(m) && pred(t))
          .reduce((s, t) => s + t.amount, 0)
      );
      return { total, byMonth };
    };

    const grossRevenue = sumBy((t) => t.type === 'income');
    const taxDeductions = sumBy(
      (t) =>
        t.type === 'expense' &&
        (t.category === 'Simples Nacional (DAS)' || t.category === 'Impostos & Tributos')
    );
    const directCosts = sumBy(
      (t) => t.type === 'expense' && t.category === 'Fornecedores'
    );
    const personnel = sumBy(
      (t) =>
        t.type === 'expense' &&
        (t.category === 'Folha de Pagamento' || t.category === 'Pró-Labore')
    );
    const operatingOther = sumBy(
      (t) =>
        t.type === 'expense' &&
        !['Simples Nacional (DAS)', 'Impostos & Tributos', 'Fornecedores', 'Folha de Pagamento', 'Pró-Labore', 'Taxas Bancárias'].includes(
          t.category
        )
    );
    const financialFees = sumBy(
      (t) => t.type === 'expense' && t.category === 'Taxas Bancárias'
    );

    const netRevenueTotal = grossRevenue.total - taxDeductions.total;
    const grossProfitTotal = netRevenueTotal - directCosts.total;
    const ebitdaTotal = grossProfitTotal - personnel.total - operatingOther.total;
    const netResultTotal = ebitdaTotal - financialFees.total;

    const netRevenueMonths = months.map((_, i) => grossRevenue.byMonth[i] - taxDeductions.byMonth[i]);
    const grossProfitMonths = months.map((_, i) => netRevenueMonths[i] - directCosts.byMonth[i]);
    const ebitdaMonths = months.map((_, i) => grossProfitMonths[i] - personnel.byMonth[i] - operatingOther.byMonth[i]);
    const netResultMonths = months.map((_, i) => ebitdaMonths[i] - financialFees.byMonth[i]);

    return {
      rows: [
        { label: '(+) Receita Bruta Operacional', total: grossRevenue.total, byMonth: grossRevenue.byMonth, tone: 'positive', bold: true },
        { label: '(−) Deduções e Impostos s/ Vendas', total: -taxDeductions.total, byMonth: taxDeductions.byMonth.map((v) => -v), tone: 'normal', bold: false },
        { label: '(=) Receita Líquida', total: netRevenueTotal, byMonth: netRevenueMonths, tone: 'neutral', bold: true },
        { label: '(−) Custos Diretos / Fornecedores', total: -directCosts.total, byMonth: directCosts.byMonth.map((v) => -v), tone: 'normal', bold: false },
        { label: '(=) Lucro Bruto', total: grossProfitTotal, byMonth: grossProfitMonths, tone: 'neutral', bold: true },
        { label: '(−) Pessoal e Pró-Labore', total: -personnel.total, byMonth: personnel.byMonth.map((v) => -v), tone: 'normal', bold: false },
        { label: '(−) Despesas Operacionais e Adm.', total: -operatingOther.total, byMonth: operatingOther.byMonth.map((v) => -v), tone: 'normal', bold: false },
        { label: '(=) Resultado Operacional (EBITDA)', total: ebitdaTotal, byMonth: ebitdaMonths, tone: 'neutral', bold: true },
        { label: '(−) Despesas e Taxas Bancárias', total: -financialFees.total, byMonth: financialFees.byMonth.map((v) => -v), tone: 'normal', bold: false },
        { label: '(=) Resultado Líquido do Exercício', total: netResultTotal, byMonth: netResultMonths, tone: 'final', bold: true },
      ],
      margin: grossRevenue.total > 0 ? (netResultTotal / grossRevenue.total) * 100 : 0,
      grossRevenueTotal: grossRevenue.total,
      netResultTotal,
    };
  }, [yearTxs, months]);

  // Realizado vs Projetado by month
  const monthlyComparison = useMemo(() => {
    return months.map((m) => {
      const realizedIn = yearTxs
        .filter((t) => t.dueDate.startsWith(m) && t.type === 'income' && isTransactionSettled(t))
        .reduce((s, t) => s + t.amount, 0);
      const plannedIn = yearTxs
        .filter((t) => t.dueDate.startsWith(m) && t.type === 'income')
        .reduce((s, t) => s + t.amount, 0);
      const realizedOut = yearTxs
        .filter((t) => t.dueDate.startsWith(m) && t.type === 'expense' && isTransactionSettled(t))
        .reduce((s, t) => s + t.amount, 0);
      const plannedOut = yearTxs
        .filter((t) => t.dueDate.startsWith(m) && t.type === 'expense')
        .reduce((s, t) => s + t.amount, 0);
      return {
        label: formatMonthShortBR(m),
        realizadoIn: Math.round(realizedIn * 100) / 100,
        previstoIn: Math.round(plannedIn * 100) / 100,
        realizadoOut: Math.round(realizedOut * 100) / 100,
        previstoOut: Math.round(plannedOut * 100) / 100,
      };
    });
  }, [months, yearTxs]);

  // Category ranking
  const categoryStats = useMemo(() => {
    const incMap = new Map<string, number>();
    const expMap = new Map<string, number>();
    yearTxs.forEach((t) => {
      if (t.type === 'income') incMap.set(t.category, (incMap.get(t.category) || 0) + t.amount);
      if (t.type === 'expense') expMap.set(t.category, (expMap.get(t.category) || 0) + t.amount);
    });
    const totalIn = Array.from(incMap.values()).reduce((a, b) => a + b, 0);
    const totalOut = Array.from(expMap.values()).reduce((a, b) => a + b, 0);
    return {
      income: Array.from(incMap.entries())
        .map(([category, amount]) => ({ category, amount, share: totalIn > 0 ? (amount / totalIn) * 100 : 0 }))
        .sort((a, b) => b.amount - a.amount),
      expense: Array.from(expMap.entries())
        .map(([category, amount]) => ({ category, amount, share: totalOut > 0 ? (amount / totalOut) * 100 : 0 }))
        .sort((a, b) => b.amount - a.amount),
      totalIn,
      totalOut,
    };
  }, [yearTxs]);

  // Tax Summary from authorized invoices
  const taxSummary = useMemo(() => {
    const authInvs = invoices.filter(
      (i) => i.status === 'authorized' && i.issueDate.startsWith(yearFilter)
    );
    const totals = authInvs.reduce(
      (acc, i) => ({
        revenue: acc.revenue + i.totalAmount,
        das: acc.das + (i.estimatedDas || 0),
        iss: acc.iss + (i.taxIss || 0),
        irrf: acc.irrf + (i.taxIrrf || 0),
        pcc: acc.pcc + (i.taxPis || 0) + (i.taxCofins || 0) + (i.taxCsll || 0),
      }),
      { revenue: 0, das: 0, iss: 0, irrf: 0, pcc: 0 }
    );
    return { count: authInvs.length, ...totals };
  }, [invoices, yearFilter]);

  const handleExport = () => {
    if (tab === 'dre') {
      downloadCsv(
        `dre-${yearFilter}.csv`,
        ['Conta Contábil', ...months.map(formatMonthShortBR), 'Total'],
        dre.rows.map((r) => [
          r.label,
          ...r.byMonth.map((v) => v.toFixed(2).replace('.', ',')),
          r.total.toFixed(2).replace('.', ','),
        ])
      );
    } else if (tab === 'categories') {
      downloadCsv(
        `categorias-${yearFilter}.csv`,
        ['Tipo', 'Categoria', 'Valor', 'Participação (%)'],
        [
          ...categoryStats.income.map((i) => ['Receita', i.category, i.amount.toFixed(2).replace('.', ','), i.share.toFixed(1).replace('.', ',')]),
          ...categoryStats.expense.map((e) => ['Despesa', e.category, e.amount.toFixed(2).replace('.', ','), e.share.toFixed(1).replace('.', ',')]),
        ]
      );
    } else {
      downloadCsv(
        `fluxo-mensal-${yearFilter}.csv`,
        ['Mês', 'Entradas Realizadas', 'Entradas Previstas', 'Saídas Realizadas', 'Saídas Previstas'],
        monthlyComparison.map((m) => [
          m.label,
          m.realizadoIn.toFixed(2).replace('.', ','),
          m.previstoIn.toFixed(2).replace('.', ','),
          m.realizadoOut.toFixed(2).replace('.', ','),
          m.previstoOut.toFixed(2).replace('.', ','),
        ])
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'dre', label: 'DRE Gerencial' },
              { id: 'cashflow', label: 'Realizado vs. Previsto' },
              { id: 'categories', label: 'Por Categoria' },
              { id: 'taxes', label: 'Resumo de Impostos' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Exercício {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Tab: DRE */}
      {tab === 'dre' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden print-surface">
          <div className="p-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Demonstrativo de Resultado do Exercício (DRE) — {yearFilter}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {company?.razaoSocial || 'Sua Empresa'} · Regime:{' '}
                {TAX_REGIME_LABELS[company?.regimeTributario || 'simples_nacional']}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <p className="text-xs text-slate-500 font-sans">Margem líquida acumulada</p>
              <p
                className={`text-lg font-semibold ${
                  dre.netResultTotal >= 0 ? 'text-[#0F766E]' : 'text-red-700'
                }`}
              >
                {formatPercent(dre.margin)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 min-w-[260px]">Estrutura contábil</th>
                  {months.map((m) => (
                    <th key={m} className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                      {formatMonthShortBR(m)}
                    </th>
                  ))}
                  <th className="py-2.5 px-4 text-right font-mono whitespace-nowrap text-slate-800">
                    Total {yearFilter}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dre.rows.map((row) => (
                  <tr
                    key={row.label}
                    className={
                      row.tone === 'final'
                        ? 'bg-[#0F766E]/5 border-t-2 border-slate-300'
                        : row.bold
                          ? 'bg-slate-50/70'
                          : ''
                    }
                  >
                    <td
                      className={`py-3 px-4 ${
                        row.bold ? 'font-semibold text-slate-900' : 'text-slate-600 pl-7'
                      }`}
                    >
                      {row.label}
                    </td>
                    {row.byMonth.map((val, idx) => (
                      <td
                        key={idx}
                        className={`py-3 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                          val < 0 ? 'text-slate-700' : row.bold ? 'text-slate-900 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {formatCurrency(val)}
                      </td>
                    ))}
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                        row.tone === 'final'
                          ? row.total >= 0
                            ? 'text-[#0F766E] font-bold text-sm'
                            : 'text-red-700 font-bold text-sm'
                          : row.bold
                            ? 'text-slate-900 font-semibold'
                            : 'text-slate-700'
                      }`}
                    >
                      {formatCurrency(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab: Realizado vs Previsto */}
      {tab === 'cashflow' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Comparativo mensal: Entradas vs. Saídas ({yearFilter})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhe valores já liquidados (realizados) contra o total previsto no período.
            </p>
          </div>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyComparison} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tickFormatter={(v: number) => formatCurrencyCompact(v)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  width={68}
                />
                <Tooltip
                  formatter={(v: unknown) => formatCurrency(Number(v) || 0)}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono, monospace',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="realizadoIn" name="Entradas realizadas" fill="#0F766E" radius={[3, 3, 0, 0]} />
                <Bar dataKey="previstoIn" name="Entradas previstas" fill="#5EEAD4" radius={[3, 3, 0, 0]} />
                <Bar dataKey="realizadoOut" name="Saídas realizadas" fill="#334155" radius={[3, 3, 0, 0]} />
                <Bar dataKey="previstoOut" name="Saídas previstas" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Tab: Categories */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Receitas por categoria
              </h2>
              <span className="font-mono tabular-nums text-sm font-semibold text-emerald-700">
                {formatCurrency(categoryStats.totalIn)}
              </span>
            </div>
            <div className="space-y-3">
              {categoryStats.income.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">Sem receitas neste ano.</p>
              ) : (
                categoryStats.income.map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{item.category}</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {formatCurrency(item.amount)} · {formatPercent(item.share)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E] rounded-full"
                        style={{ width: `${Math.min(100, item.share)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Despesas por categoria
              </h2>
              <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                {formatCurrency(categoryStats.totalOut)}
              </span>
            </div>
            <div className="space-y-3">
              {categoryStats.expense.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">Sem despesas neste ano.</p>
              ) : (
                categoryStats.expense.map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{item.category}</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {formatCurrency(item.amount)} · {formatPercent(item.share)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-700 rounded-full"
                        style={{ width: `${Math.min(100, item.share)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Tab: Taxes */}
      {tab === 'taxes' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Estimativa tributária baseada em notas autorizadas ({yearFilter})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Regime configurado: {TAX_REGIME_LABELS[company?.regimeTributario || 'simples_nacional']} · Alíquota efetiva: {formatPercent(company?.aliquotaSimples ?? 6.5)}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Base de cálculo ({taxSummary.count} NF)</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                {formatCurrency(taxSummary.revenue)}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">DAS estimado</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#0F766E] mt-1">
                {formatCurrency(taxSummary.das)}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">ISS destacado (NFS-e)</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-1">
                {formatCurrency(taxSummary.iss)}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Retenções (IRRF + PCC)</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-amber-700 mt-1">
                {formatCurrency(taxSummary.irrf + taxSummary.pcc)}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Estes valores são estimativas gerenciais para planejamento de caixa. Sempre confirme a apuração oficial da guia DAS/DARF com seu contador.
          </p>
        </section>
      )}
    </div>
  );
}
