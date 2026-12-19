import type { Timestamp } from 'firebase/firestore';
import { z } from 'zod';

export type TaxRegime =
  | 'mei'
  | 'simples_nacional'
  | 'lucro_presumido'
  | 'lucro_real';

export type AccountType = 'corrente' | 'pagamento' | 'poupanca' | 'caixa';
export type ConnectionStatus = 'connected' | 'manual' | 'sync_required';
export type TransactionType = 'income' | 'expense' | 'transfer';
export type TransactionStatus = 'pending' | 'paid' | 'received' | 'overdue';
export type RecurrenceType = 'none' | 'monthly' | 'quarterly' | 'yearly';
export type TransactionSource = 'manual' | 'invoice' | 'bank_import';
export type InvoiceType = 'NFSe' | 'NFe' | 'NFCe';
export type InvoiceStatus = 'draft' | 'authorized' | 'cancelled';
export type RuleMatchType = 'income' | 'expense' | 'any';

export interface CompanyProfile {
  ownerId: string;
  razaoSocial: string;
  nomeFantasia?: string;
  cnpj?: string;
  inscricaoMunicipal?: string;
  inscricaoEstadual?: string;
  regimeTributario: TaxRegime;
  aliquotaSimples: number;
  emailFiscal?: string;
  telefone?: string;
  endereco?: string;
  cidadeUf?: string;
  invoicePrefix?: string;
  nextInvoiceNumber: number;
  alertDaysBefore: number;
  notifyOverdue: boolean;
  demoSeeded?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankAccount {
  id: string;
  ownerId: string;
  name: string;
  bankName: string;
  bankCode?: string;
  agency?: string;
  accountNumber?: string;
  accountType: AccountType;
  initialBalance: number;
  connectionStatus: ConnectionStatus;
  lastSyncAt?: string;
  color?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Transaction {
  id: string;
  ownerId: string;
  type: TransactionType;
  description: string;
  counterparty?: string;
  category: string;
  costCenter?: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  paymentDate?: string; // YYYY-MM-DD or ''
  status: TransactionStatus;
  bankAccountId?: string;
  invoiceId?: string;
  recurrence: RecurrenceType;
  reconciled: boolean;
  source: TransactionSource;
  externalRef?: string;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InvoiceItem {
  description: string;
  code: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Invoice {
  id: string;
  ownerId: string;
  number: string;
  series: string;
  type: InvoiceType;
  status: InvoiceStatus;
  customerName: string;
  customerDoc: string;
  customerEmail?: string;
  customerAddress?: string;
  issueDate: string;
  dueDate: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  taxIss?: number;
  taxPis?: number;
  taxCofins?: number;
  taxIrrf?: number;
  taxCsll?: number;
  estimatedDas?: number;
  totalAmount: number;
  netAmount: number;
  accessKey?: string;
  notes?: string;
  cancelReason?: string;
  linkedTransactionId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CategorizationRule {
  id: string;
  ownerId: string;
  keyword: string;
  matchType: RuleMatchType;
  category: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AlertDismissal {
  id: string;
  ownerId: string;
  transactionId: string;
  status: 'dismissed' | 'snoozed';
  snoozeUntil?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankImportLog {
  id: string;
  ownerId: string;
  bankAccountId: string;
  fileName: string;
  format: 'OFX' | 'CSV' | 'SYNC';
  importedCount: number;
  skippedDuplicates: number;
  autoCategorizedCount: number;
  createdAt?: Timestamp;
}

export type AppView =
  | 'dashboard'
  | 'cashflow'
  | 'invoices'
  | 'banking'
  | 'reports'
  | 'alerts'
  | 'settings';

export const INCOME_CATEGORIES = [
  'Receita de Serviços',
  'Venda de Mercadorias',
  'Contratos Recorrentes',
  'Consultoria',
  'Rendimentos Financeiros',
  'Outras Receitas',
] as const;

export const EXPENSE_CATEGORIES = [
  'Simples Nacional (DAS)',
  'Impostos & Tributos',
  'Folha de Pagamento',
  'Pró-Labore',
  'Fornecedores',
  'Aluguel & Condomínio',
  'Software & Cloud',
  'Marketing & Publicidade',
  'Energia & Internet',
  'Contabilidade & Jurídico',
  'Taxas Bancárias',
  'Viagens & Deslocamento',
  'Material de Escritório',
  'Outras Despesas',
] as const;

export const ALL_CATEGORIES = [
  ...INCOME_CATEGORIES,
  ...EXPENSE_CATEGORIES,
  'Transferência entre Contas',
] as const;

export const COST_CENTERS = [
  'Geral',
  'Comercial',
  'Operações',
  'Tecnologia',
  'Administrativo',
  'Marketing',
] as const;

export const BRAZILIAN_BANKS = [
  { code: '260', name: 'Nubank PJ', color: '#6D28D9' },
  { code: '341', name: 'Itaú Empresas', color: '#EA580C' },
  { code: '077', name: 'Banco Inter PJ', color: '#F97316' },
  { code: '001', name: 'Banco do Brasil', color: '#CA8A04' },
  { code: '403', name: 'Cora SCD', color: '#DB2777' },
  { code: '237', name: 'Bradesco Empresas', color: '#DC2626' },
  { code: '033', name: 'Santander Empresas', color: '#B91C1C' },
  { code: '104', name: 'Caixa Econômica PJ', color: '#0369A1' },
  { code: '000', name: 'Caixa Físico / Carteira', color: '#0F766E' },
] as const;

export const TAX_REGIME_LABELS: Record<TaxRegime, string> = {
  mei: 'MEI',
  simples_nacional: 'Simples Nacional',
  lucro_presumido: 'Lucro Presumido',
  lucro_real: 'Lucro Real',
};

// Synchronized Zod schemas matching firebase-blueprint.json limits
export const transactionInputSchema = z.object({
  type: z.enum(['income', 'expense', 'transfer']),
  description: z.string().trim().min(2, 'Informe uma descrição').max(160),
  counterparty: z.string().trim().max(120).optional().default(''),
  category: z.string().trim().min(2, 'Selecione a categoria').max(60),
  costCenter: z.string().trim().max(60).optional().default('Geral'),
  amount: z.number().positive('Valor deve ser maior que zero').max(1000000000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
  paymentDate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Data inválida')
    .optional()
    .default(''),
  status: z.enum(['pending', 'paid', 'received', 'overdue']),
  bankAccountId: z.string().max(128).optional().default(''),
  recurrence: z.enum(['none', 'monthly', 'quarterly', 'yearly']).default('none'),
  reconciled: z.boolean().default(false),
  notes: z.string().trim().max(500).optional().default(''),
});

export const companyProfileInputSchema = z.object({
  razaoSocial: z.string().trim().min(2, 'Informe a Razão Social').max(160),
  nomeFantasia: z.string().trim().max(120).optional().default(''),
  cnpj: z
    .string()
    .trim()
    .max(20)
    .regex(/^[0-9./\-]*$/, 'CNPJ contém caracteres inválidos')
    .optional()
    .default(''),
  inscricaoMunicipal: z.string().trim().max(40).optional().default(''),
  inscricaoEstadual: z.string().trim().max(40).optional().default(''),
  regimeTributario: z.enum([
    'mei',
    'simples_nacional',
    'lucro_presumido',
    'lucro_real',
  ]),
  aliquotaSimples: z.number().min(0).max(40),
  emailFiscal: z.string().trim().max(160).optional().default(''),
  telefone: z.string().trim().max(30).optional().default(''),
  endereco: z.string().trim().max(240).optional().default(''),
  cidadeUf: z.string().trim().max(80).optional().default(''),
  invoicePrefix: z.string().trim().max(16).optional().default('NFS'),
  nextInvoiceNumber: z.number().int().min(1).max(99999999),
  alertDaysBefore: z.number().int().min(0).max(90),
  notifyOverdue: z.boolean(),
});
