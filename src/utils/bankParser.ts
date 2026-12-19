import type {
  CategorizationRule,
  Transaction,
  TransactionType,
} from '../types/accounting';
import { parseBrazilianNumber, todayIso } from './formatters';

export interface ParsedBankEntry {
  externalRef: string;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // Always positive
  type: TransactionType;
  category: string;
  autoCategorized: boolean;
  isDuplicate: boolean;
  matchedTransactionId?: string;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function applyCategorizationRules(
  description: string,
  type: TransactionType,
  rules: CategorizationRule[]
): { category: string; matched: boolean } {
  const normDesc = normalizeText(description);
  for (const rule of rules) {
    if (!rule.active) continue;
    if (rule.matchType !== 'any' && rule.matchType !== type) continue;
    const normKey = normalizeText(rule.keyword);
    if (normKey && normDesc.includes(normKey)) {
      return { category: rule.category, matched: true };
    }
  }
  // Built-in intelligent fallback keywords for Brazilian SMB bank feeds
  const builtinRules: { keys: string[]; type: TransactionType | 'any'; category: string }[] = [
    { keys: ['aws', 'amazon web', 'google cloud', 'azure', 'vercel', 'github', 'slack', 'notion', 'openai'], type: 'expense', category: 'Software & Cloud' },
    { keys: ['meta ads', 'google ads', 'facebook', 'instagram', 'linkedin ads'], type: 'expense', category: 'Marketing & Publicidade' },
    { keys: ['das', 'simples nacional', 'darf', 'receita federal', 'iss', 'sefaz'], type: 'expense', category: 'Simples Nacional (DAS)' },
    { keys: ['tarifa', 'iof', 'anuidade', 'ted doc'], type: 'expense', category: 'Taxas Bancárias' },
    { keys: ['enel', 'light', 'copel', 'sabesp', 'vivo', 'claro', 'tim', 'internet'], type: 'expense', category: 'Energia & Internet' },
    { keys: ['aluguel', 'condominio', 'imobiliaria'], type: 'expense', category: 'Aluguel & Condomínio' },
    { keys: ['pro-labore', 'prolabore'], type: 'expense', category: 'Pró-Labore' },
    { keys: ['folha', 'salario', 'fgts', 'inss'], type: 'expense', category: 'Folha de Pagamento' },
    { keys: ['contador', 'contabilidade', 'advocacia', 'juridico'], type: 'expense', category: 'Contabilidade & Jurídico' },
    { keys: ['uber', '99', 'latam', 'gol', 'azul', 'hotel', 'combustivel'], type: 'expense', category: 'Viagens & Deslocamento' },
    { keys: ['rendimento', 'cdb', 'aplicacao'], type: 'income', category: 'Rendimentos Financeiros' },
  ];
  for (const r of builtinRules) {
    if (r.type !== 'any' && r.type !== type) continue;
    if (r.keys.some((k) => normDesc.includes(k))) {
      return { category: r.category, matched: true };
    }
  }
  return {
    category: type === 'income' ? 'Receita de Serviços' : 'Outras Despesas',
    matched: false,
  };
}

function parseOfxDate(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return todayIso();
}

function parseDateFlexible(raw: string): string {
  const cleaned = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    return cleaned.slice(0, 10);
  }
  const brMatch = cleaned.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  return parseOfxDate(cleaned);
}

function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
  const match = block.match(regex);
  return match ? match[1].trim() : '';
}

export function parseOfxStatement(
  content: string,
  rules: CategorizationRule[],
  existingTransactions: Transaction[]
): ParsedBankEntry[] {
  const blocks = content.split(/<STMTTRN>/i).slice(1);
  const existingRefs = new Set(
    existingTransactions.map((t) => t.externalRef).filter(Boolean)
  );

  return blocks
    .map((block, index): ParsedBankEntry | null => {
      const endIdx = block.search(/<\/STMTTRN>/i);
      const section = endIdx >= 0 ? block.slice(0, endIdx) : block;
      const rawAmount = parseBrazilianNumber(extractTag(section, 'TRNAMT'));
      if (!rawAmount || rawAmount === 0) return null;

      const date = parseOfxDate(extractTag(section, 'DTPOSTED'));
      const memo = extractTag(section, 'MEMO');
      const name = extractTag(section, 'NAME');
      const description = (memo || name || `Movimento bancário ${index + 1}`).slice(0, 160);
      const fitId = extractTag(section, 'FITID') || `ofx_${date}_${Math.round(Math.abs(rawAmount) * 100)}_${index}`;
      const type: TransactionType = rawAmount >= 0 ? 'income' : 'expense';
      const absAmount = Math.round(Math.abs(rawAmount) * 100) / 100;

      const { category, matched } = applyCategorizationRules(description, type, rules);
      const isDuplicate =
        existingRefs.has(fitId) ||
        existingTransactions.some(
          (tx) =>
            tx.type === type &&
            Math.abs(tx.amount - absAmount) < 0.01 &&
            (tx.paymentDate === date || tx.dueDate === date) &&
            normalizeText(tx.description) === normalizeText(description)
        );

      const candidateMatch = existingTransactions.find(
        (tx) =>
          !tx.reconciled &&
          tx.type === type &&
          Math.abs(tx.amount - absAmount) < 0.01 &&
          Math.abs(new Date(tx.dueDate).getTime() - new Date(date).getTime()) <= 5 * 86400000
      );

      return {
        externalRef: fitId.slice(0, 100),
        date,
        description,
        amount: absAmount,
        type,
        category,
        autoCategorized: matched,
        isDuplicate,
        matchedTransactionId: candidateMatch?.id,
      };
    })
    .filter((entry): entry is ParsedBankEntry => entry !== null);
}

export function parseCsvStatement(
  content: string,
  rules: CategorizationRule[],
  existingTransactions: Transaction[]
): ParsedBankEntry[] {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const delimiter = lines[0].includes(';') ? ';' : ',';
  const splitCsvLine = (line: string) => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map(normalizeText);
  const dateIdx = headers.findIndex((h) => h.includes('data') || h.includes('date'));
  const descIdx = headers.findIndex(
    (h) => h.includes('desc') || h.includes('histor') || h.includes('titulo') || h.includes('memo')
  );
  const valIdx = headers.findIndex(
    (h) => h.includes('valor') || h.includes('amount') || h.includes('value')
  );
  const idIdx = headers.findIndex(
    (h) => h.includes('identificador') || h.includes('id') || h.includes('fitid') || h.includes('ref')
  );

  const safeDateIdx = dateIdx >= 0 ? dateIdx : 0;
  const safeValIdx = valIdx >= 0 ? valIdx : Math.min(1, headers.length - 1);
  const safeDescIdx = descIdx >= 0 ? descIdx : Math.min(2, headers.length - 1);

  const existingRefs = new Set(
    existingTransactions.map((t) => t.externalRef).filter(Boolean)
  );

  return lines
    .slice(1)
    .map((line, index): ParsedBankEntry | null => {
      const cols = splitCsvLine(line);
      if (cols.length < 2) return null;
      const date = parseDateFlexible(cols[safeDateIdx] || '');
      const rawAmount = parseBrazilianNumber(cols[safeValIdx] || '');
      if (!rawAmount || rawAmount === 0) return null;

      const description = (cols[safeDescIdx] || `Lançamento CSV ${index + 1}`)
        .replace(/^"|"$/g, '')
        .slice(0, 160);
      const refRaw = idIdx >= 0 && cols[idIdx] ? cols[idIdx] : '';
      const externalRef = (
        refRaw || `csv_${date}_${Math.round(Math.abs(rawAmount) * 100)}_${description.slice(0, 18).replace(/\W/g, '')}`
      ).slice(0, 100);
      const type: TransactionType = rawAmount >= 0 ? 'income' : 'expense';
      const absAmount = Math.round(Math.abs(rawAmount) * 100) / 100;

      const { category, matched } = applyCategorizationRules(description, type, rules);
      const isDuplicate =
        existingRefs.has(externalRef) ||
        existingTransactions.some(
          (tx) =>
            tx.type === type &&
            Math.abs(tx.amount - absAmount) < 0.01 &&
            (tx.paymentDate === date || tx.dueDate === date) &&
            normalizeText(tx.description) === normalizeText(description)
        );

      const candidateMatch = existingTransactions.find(
        (tx) =>
          !tx.reconciled &&
          tx.type === type &&
          Math.abs(tx.amount - absAmount) < 0.01 &&
          Math.abs(new Date(tx.dueDate).getTime() - new Date(date).getTime()) <= 5 * 86400000
      );

      return {
        externalRef,
        date,
        description,
        amount: absAmount,
        type,
        category,
        autoCategorized: matched,
        isDuplicate,
        matchedTransactionId: candidateMatch?.id,
      };
    })
    .filter((entry): entry is ParsedBankEntry => entry !== null);
}
