import {
  ArrowRight,
  BarChart3,
  BellRing,
  Building2,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthGate() {
  const { signInWithGoogle, signingIn, authError } = useAuth();

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ContábilClaro
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#recursos" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Recursos
            </a>
            <a href="#fiscal" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Notas Fiscais
            </a>
            <a href="#conciliacao" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Conciliação
            </a>
            <a href="#seguranca" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Segurança
            </a>
          </nav>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Entrando...' : 'Entrar'}
          </button>
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-medium text-[#0F766E]">
              Contabilidade · Notas Fiscais · Fluxo de Caixa
            </p>
            <h1 className="font-display text-4xl lg:text-[46px] font-bold leading-[1.12] tracking-tight text-slate-900 [text-wrap:balance]">
              Gestão contábil e fiscal clara para pequenas empresas
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Emita notas fiscais (NFS-e, NF-e e NFC-e), importe extratos bancários OFX e CSV com categorização automática, acompanhe seu fluxo de caixa em tempo real e nunca perca um vencimento.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
                  <path d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.38-1.48 4.04-5.51 4.04-3.31 0-6.01-2.74-6.01-6.12s2.7-6.12 6.01-6.12c1.89 0 3.15.81 3.87 1.5l2.64-2.54C17.03 3.01 14.84 2 12.17 2 6.84 2 2.5 6.34 2.5 11.75S6.84 21.5 12.17 21.5c5.58 0 9.28-3.92 9.28-9.45 0-.64-.07-1.12-.1-1.95z" />
                </svg>
                {signingIn ? 'Conectando conta...' : 'Entrar com Google'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500">
                Seus dados ficam isolados e salvos na sua conta privada.
              </span>
            </div>

            {authError && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 max-w-md">
                {authError}
              </p>
            )}
          </div>

          {/* Crisp Architectural SVG Cash Flow Illustration */}
          <div className="lg:col-span-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-slate-500">Exemplo de visão executiva</p>
                  <p className="font-display text-lg font-semibold text-slate-900">
                    Fluxo de caixa consolidado
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="text-xs text-slate-500">Saldo em conta</p>
                  <p className="text-lg font-semibold text-[#0F766E]">R$ 95.892,00</p>
                </div>
              </div>

              <svg
                viewBox="0 0 480 180"
                className="w-full h-44"
                role="img"
                aria-label="Ilustração gráfica do fluxo de caixa mensal"
              >
                <defs>
                  <linearGradient id="previewArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0F766E" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#0F766E" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                {[30, 75, 120, 160].map((y) => (
                  <line
                    key={y}
                    x1="12"
                    y1={y}
                    x2="468"
                    y2={y}
                    stroke="#E2E8F0"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                ))}
                {/* Income bars */}
                {[
                  { x: 34, h: 68 },
                  { x: 108, h: 86 },
                  { x: 182, h: 74 },
                  { x: 256, h: 108 },
                  { x: 330, h: 96 },
                  { x: 404, h: 124 },
                ].map((bar) => (
                  <rect
                    key={bar.x}
                    x={bar.x}
                    y={160 - bar.h}
                    width="18"
                    height={bar.h}
                    rx="3"
                    fill="#0F766E"
                    fillOpacity="0.85"
                  />
                ))}
                {/* Expense bars */}
                {[
                  { x: 56, h: 48 },
                  { x: 130, h: 52 },
                  { x: 204, h: 56 },
                  { x: 278, h: 60 },
                  { x: 352, h: 58 },
                  { x: 426, h: 64 },
                ].map((bar) => (
                  <rect
                    key={bar.x}
                    x={bar.x}
                    y={160 - bar.h}
                    width="18"
                    height={bar.h}
                    rx="3"
                    fill="#CBD5E1"
                  />
                ))}
                {/* Balance line */}
                <path
                  d="M 43 108 L 117 92 L 191 84 L 265 62 L 339 50 L 413 28 L 413 160 L 43 160 Z"
                  fill="url(#previewArea)"
                />
                <path
                  d="M 43 108 L 117 92 L 191 84 L 265 62 L 339 50 L 413 28"
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {[
                  [43, 108],
                  [117, 92],
                  [191, 84],
                  [265, 62],
                  [339, 50],
                  [413, 28],
                ].map(([cx, cy]) => (
                  <circle key={cx} cx={cx} cy={cy} r="3.5" fill="#0F172A" />
                ))}
              </svg>

              <div className="grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 font-mono tabular-nums text-xs">
                <div>
                  <span className="text-slate-500 block font-sans">Entradas</span>
                  <span className="text-emerald-700 font-semibold">R$ 55.500,00</span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Saídas</span>
                  <span className="text-slate-800 font-semibold">R$ 32.128,00</span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Margem líquida</span>
                  <span className="text-[#0F766E] font-semibold">42,1%</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="recursos" className="max-w-6xl mx-auto px-6 pb-20">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 border-t border-slate-200 pt-12">
            <div id="fiscal" className="space-y-2.5">
              <FileText className="w-5 h-5 text-[#0F766E]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Emissão de Notas Fiscais
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                NFS-e, NF-e e NFC-e com cálculo automático de impostos, prévia DANFE para impressão, exportação XML e lançamento automático no caixa.
              </p>
            </div>
            <div id="conciliacao" className="space-y-2.5">
              <Building2 className="w-5 h-5 text-[#0F766E]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Integração Bancária OFX/CSV
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Importe extratos reais de Nubank PJ, Itaú, Inter, BB e outros bancos com detecção de duplicidades e regras de categorização.
              </p>
            </div>
            <div className="space-y-2.5">
              <BarChart3 className="w-5 h-5 text-[#0F766E]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                DRE e Relatórios Detalhados
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Demonstrativo de Resultado mensal, realizado vs. projetado, análise por centro de custo e resumo de impostos exportáveis em CSV.
              </p>
            </div>
            <div id="seguranca" className="space-y-2.5">
              <BellRing className="w-5 h-5 text-[#0F766E]" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Alertas de Vencimento
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Acompanhe contas vencidas, que vencem hoje e próximos 7 ou 30 dias com baixa rápida e controle de privacidade por usuário.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>ContábilClaro · Gestão contábil para pequenas empresas</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
            Acesso autenticado e dados privados em nuvem
          </span>
        </div>
      </footer>
    </div>
  );
}
