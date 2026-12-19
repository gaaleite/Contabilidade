import type { Transaction, TransactionStatus } from '../types/accounting';

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const brlCompactFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatCurrency(value: number): string {
  return brlFormatter.format(Number.isFinite(value) ? value : 0);
}

export function formatCurrencyCompact(value: number): string {
  return brlCompactFormatter.format(Number.isFinite(value) ? value : 0);
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0,0%';
  return `${value.toFixed(1).replace('.', ',')}%`;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffDaysFromToday(isoDate: string): number {
  const today = todayIso();
  const [ty, tm, td] = today.split('-').map(Number);
  const [dy, dm, dd] = isoDate.split('-').map(Number);
  const tMs = Date.UTC(ty, (tm || 1) - 1, td || 1);
  const dMs = Date.UTC(dy, (dm || 1) - 1, dd || 1);
  return Math.round((dMs - tMs) / (1000 * 60 * 60 * 24));
}

export function formatDateBR(isoDate?: string): string {
  if (!isoDate || isoDate.length < 10) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatMonthShortBR(yearMonth: string): string {
  const months = [
    'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
    'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
  ];
  const [y, m] = yearMonth.split('-').map(Number);
  const label = months[(m || 1) - 1] ?? '';
  return `${label}/${String(y).slice(-2)}`;
}

export function formatCpfCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return digits
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export function isTransactionSettled(tx: Transaction): boolean {
  return tx.status === 'paid' || tx.status === 'received';
}

export function getEffectiveStatus(tx: Transaction): TransactionStatus {
  if (tx.status === 'paid' || tx.status === 'received') return tx.status;
  if (tx.dueDate < todayIso()) return 'overdue';
  return 'pending';
}

export function getStatusLabel(status: TransactionStatus): string {
  switch (status) {
    case 'paid':
      return 'Pago';
    case 'received':
      return 'Recebido';
    case 'overdue':
      return 'Vencido';
    case 'pending':
    default:
      return 'Em aberto';
  }
}

export function generateAccessKey(number: string, cnpj?: string): string {
  const cleanCnpj = (cnpj || '00000000000191').replace(/\D/g, '').padEnd(14, '0').slice(0, 14);
  const dt = new Date();
  const yymm = `${String(dt.getFullYear()).slice(-2)}${String(dt.getMonth() + 1).padStart(2, '0')}`;
  const numPart = number.replace(/\D/g, '').padStart(9, '0').slice(0, 9);
  const randomSeed = Math.floor(10000000 + Math.random() * 89999999).toString();
  const base = `35${yymm}${cleanCnpj}55001${numPart}1${randomSeed}`.slice(0, 43);
  // Simple mod-11 check digit
  let weight = 2;
  let sum = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    sum += Number(base[i]) * weight;
    weight = weight >= 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  const dv = rem < 2 ? 0 : 11 - rem;
  return `${base}${dv}`;
}

export function formatAccessKey(key?: string): string {
  if (!key) return 'Aguardando autorização';
  return key.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [
      headers.map(escape).join(';'),
      ...rows.map((row) => row.map(escape).join(';')),
    ].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function parseBrazilianNumber(raw: string): number {
  const cleaned = raw.trim().replace(/[R$\s]/g, '');
  if (!cleaned) return 0;
  // Detect comma decimal (Brazilian format) vs dot decimal
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return Number(cleaned.replace(/,/g, '')) || 0;
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.')) || 0;
  }
  return Number(cleaned) || 0;
}

export function sanitizeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
