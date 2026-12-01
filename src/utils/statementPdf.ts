import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { CONFIG } from '../config';
import {
  CollectionRecord,
  CollectionReport,
  CustomerDueReminder,
  CustomerLoanEmiItem,
  CustomerPortalAccountItem,
} from '../types';
import {
  inferLoanCalculationMethod,
  getLoanMethodLabelMr,
} from './loanCalculator';

export type StatementPeriodKey = 'ALL' | '1M' | '3M' | '6M';
export type PdfExportAction = 'SHARE' | 'PRINT';

export interface StatementTransactionRow {
  date: string;
  narration: string;
  reference?: string;
  drAmount: number;
  crAmount: number;
  balance?: number;
}

export interface PassbookPdfPayload {
  productType: string;
  accountNo: string;
  oldAccountNo?: string;
  schemeName?: string;
  customerName: string;
  cifNo?: string;
  memberNo?: string;
  branchName?: string;
  interestRate?: number;
  currentBalance: number;
  periodLabel?: string;
  transactions: StatementTransactionRow[];
}

export interface LoanStatementPdfPayload {
  customerName: string;
  cifNo?: string;
  memberNo?: string;
  branchName?: string;
  loan: CustomerPortalAccountItem;
  due?: CustomerDueReminder | null;
  transactions: StatementTransactionRow[];
  schedule: CustomerLoanEmiItem[];
  periodLabel?: string;
}

export interface FdCertificatePdfPayload {
  customerName: string;
  cifNo?: string;
  memberNo?: string;
  branchName?: string;
  fd: CustomerPortalAccountItem;
}

export interface LoanApplicationPdfPayload {
  referenceNo: string;
  createdAt?: string;
  status?: string;
  title: string;
  amount?: number;
  customerName: string;
  cifNo?: string;
  memberNo?: string;
  mobileNo?: string;
  branchName?: string;
  details: { label: string; value: string }[];
}

/**
 * Parses pipe-delimited `Key: Value | Key: Value` strings (from Live CBS service request subtitles)
 * into structured label/value pairs so Manager & Customer views always show a clean grid.
 */
export const parseStructuredSubtitle = (
  subtitle?: string
): { label: string; value: string }[] => {
  if (!subtitle) return [];
  const parts = String(subtitle)
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  const parsed: { label: string; value: string }[] = [];
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx > 0 && colonIdx < part.length - 1) {
      const label = part.slice(0, colonIdx).trim();
      const value = part.slice(colonIdx + 1).trim();
      if (label && value) {
        parsed.push({ label, value });
      }
    }
  }
  return parsed;
};

const escapeHtml = (input: unknown): string =>
  String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatInr = (val: unknown): string => {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

const cleanAccountNo = (val?: string): string =>
  String(val || '').replace(/\s+/g, ' ').trim();

const sanitizeFileName = (val: string): string =>
  val
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .replace(/_+/g, '_')
    .slice(0, 64) || 'Statement';

const formatTodayStamp = (): string => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
};

const formatIsoDateFile = (): string => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

export const getProductLabelMr = (productType: string): string => {
  switch (String(productType || '').toUpperCase()) {
    case 'SAVING':
      return 'बचत खाते (Saving Account)';
    case 'PIGMY':
      return 'पिग्मी खाते (Pigmy Deposit)';
    case 'RD':
      return 'आवर्ती ठेव (Recurring Deposit)';
    case 'FD':
      return 'मुदत ठेव (Fixed Deposit)';
    case 'LOAN':
      return 'कर्ज खाते (Loan Account)';
    default:
      return productType || 'खाते';
  }
};

export const parseStatementDate = (raw?: string): Date | null => {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (s === 'आज' || s.toLowerCase() === 'today') {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  // DD/MM/YYYY or DD-MM-YYYY (with optional time)
  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const year = Number(dmyMatch[3]);
    const dt = new Date(year, month, day);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // YYYY-MM-DD
  const ymdMatch = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    const dt = new Date(year, month, day);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const filterTransactionsByPeriod = <T extends { date: string }>(
  transactions: T[],
  period: StatementPeriodKey
): { filtered: T[]; periodLabel: string } => {
  if (period === 'ALL') {
    return { filtered: transactions, periodLabel: 'सर्व उपलब्ध व्यवहार (All)' };
  }
  const months = period === '1M' ? 1 : period === '3M' ? 3 : 6;
  const periodLabel =
    period === '1M'
      ? 'मागील १ महिना (Last 30 Days)'
      : period === '3M'
      ? 'मागील ३ महिने (Last 3 Months)'
      : 'मागील ६ महिने (Last 6 Months)';

  const now = new Date();
  const cutoff = new Date(now.getFullYear(), now.getMonth() - months, now.getDate());
  const filtered = transactions.filter((tx) => {
    const dt = parseStatementDate(tx.date);
    // Keep rows with unparseable dates so we never silently hide live CBS rows
    if (!dt) return true;
    return dt >= cutoff;
  });

  return { filtered, periodLabel };
};

const BASE_PDF_CSS = `
  @page {
    size: A4;
    margin: 12mm;
  }
  * {
    box-sizing: border-box;
  }
  body {
    font-family: 'Noto Sans Devanagari', 'Roboto', 'Segoe UI', Arial, sans-serif;
    color: #0F172A;
    font-size: 11px;
    line-height: 1.45;
    margin: 0;
    padding: 0;
  }
  .header-banner {
    background: #1E3A8A;
    color: #FFFFFF;
    padding: 14px 16px;
    border-radius: 8px;
    margin-bottom: 12px;
  }
  .header-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }
  .sanstha-name {
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.2px;
    margin: 0;
  }
  .doc-subtitle {
    font-size: 11px;
    color: #DBEAFE;
    margin-top: 3px;
    font-weight: 600;
  }
  .gen-meta {
    text-align: right;
    font-size: 9.5px;
    color: #BFDBFE;
    white-space: nowrap;
  }
  .info-card {
    border: 1px solid #CBD5E1;
    border-radius: 7px;
    padding: 10px 12px;
    margin-bottom: 12px;
    background: #F8FAFC;
  }
  .info-grid {
    width: 100%;
    border-collapse: collapse;
  }
  .info-grid td {
    padding: 3px 6px;
    vertical-align: top;
    font-size: 10.5px;
  }
  .info-label {
    color: #475569;
    font-weight: 600;
    width: 20%;
    white-space: nowrap;
  }
  .info-val {
    color: #0F172A;
    font-weight: 700;
    width: 30%;
  }
  .kpi-row {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;
  }
  .kpi-box {
    flex: 1;
    border: 1px solid #CBD5E1;
    border-radius: 7px;
    padding: 8px 10px;
    background: #FFFFFF;
  }
  .kpi-box.accent-green {
    border-color: #86EFAC;
    background: #F0FDF4;
  }
  .kpi-box.accent-red {
    border-color: #FCA5A5;
    background: #FEF2F2;
  }
  .kpi-box.accent-blue {
    border-color: #93C5FD;
    background: #EFF6FF;
  }
  .kpi-box.accent-amber {
    border-color: #FCD34D;
    background: #FFFBEB;
  }
  .kpi-label {
    font-size: 9.5px;
    color: #475569;
    font-weight: 700;
  }
  .kpi-val {
    font-size: 13.5px;
    font-weight: 800;
    color: #0F172A;
    margin-top: 2px;
  }
  .section-title {
    font-size: 12px;
    font-weight: 800;
    color: #1E3A8A;
    margin: 12px 0 6px;
    padding-bottom: 4px;
    border-bottom: 1.5px solid #BFDBFE;
  }
  table.ledger {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 12px;
  }
  table.ledger thead {
    display: table-header-group;
  }
  table.ledger tr {
    page-break-inside: avoid;
  }
  table.ledger th {
    background: #1E293B;
    color: #FFFFFF;
    font-size: 10px;
    font-weight: 700;
    padding: 6px 7px;
    text-align: left;
    border: 1px solid #334155;
  }
  table.ledger th.num,
  table.ledger td.num {
    text-align: right;
    white-space: nowrap;
  }
  table.ledger td {
    padding: 5.5px 7px;
    border: 1px solid #E2E8F0;
    font-size: 10px;
    vertical-align: top;
  }
  table.ledger tbody tr:nth-child(even) {
    background: #F8FAFC;
  }
  table.ledger tfoot td {
    background: #EFF6FF;
    font-weight: 800;
    border-top: 1.5px solid #1E3A8A;
    color: #0F172A;
  }
  .amt-cr {
    color: #15803D;
    font-weight: 700;
  }
  .amt-dr {
    color: #B91C1C;
    font-weight: 700;
  }
  .ref-sub {
    display: block;
    font-size: 8.8px;
    color: #64748B;
    margin-top: 1px;
  }
  .badge {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 999px;
    font-size: 8.5px;
    font-weight: 700;
  }
  .badge-paid { background: #DCFCE7; color: #166534; }
  .badge-overdue { background: #FEE2E2; color: #991B1B; }
  .badge-due { background: #FEF3C7; color: #92400E; }
  .badge-upcoming { background: #F1F5F9; color: #475569; }
  .empty-box {
    border: 1px dashed #CBD5E1;
    border-radius: 6px;
    padding: 14px;
    text-align: center;
    color: #64748B;
    font-size: 10.5px;
    margin-bottom: 12px;
  }
  .footer-note {
    margin-top: 14px;
    padding-top: 8px;
    border-top: 1px solid #CBD5E1;
    font-size: 9px;
    color: #64748B;
    display: flex;
    justify-content: space-between;
    gap: 10px;
  }
`;

export const buildPassbookStatementHtml = (payload: PassbookPdfPayload): string => {
  const sanstha = escapeHtml(CONFIG.SANSTHA_NAME);
  const accNo = escapeHtml(cleanAccountNo(payload.accountNo) || '-');
  const productLabel = escapeHtml(getProductLabelMr(payload.productType));
  const generatedAt = escapeHtml(formatTodayStamp());
  const isLoan = String(payload.productType || '').toUpperCase() === 'LOAN';

  const totalCredit = payload.transactions.reduce((sum, tx) => sum + Number(tx.crAmount || 0), 0);
  const totalDebit = payload.transactions.reduce((sum, tx) => sum + Number(tx.drAmount || 0), 0);

  const txRowsHtml =
    payload.transactions.length === 0
      ? `<div class="empty-box">निवडलेल्या कालावधीत कोणतेही व्यवहार आढळले नाहीत.</div>`
      : `
      <table class="ledger">
        <thead>
          <tr>
            <th style="width: 14%;">दिनांक</th>
            <th style="width: 40%;">तपशील / पावती क्र.</th>
            <th class="num" style="width: 15%;">नावे (Debit)</th>
            <th class="num" style="width: 15%;">जमा (Credit)</th>
            <th class="num" style="width: 16%;">शिल्लक (Bal)</th>
          </tr>
        </thead>
        <tbody>
          ${payload.transactions
            .map((tx) => {
              const balNum = Number(tx.balance || 0);
              const balDisplay = balNum > 0 ? escapeHtml(formatInr(balNum)) : '-';
              return `
                <tr>
                  <td>${escapeHtml(tx.date || '-')}</td>
                  <td>
                    ${escapeHtml(tx.narration || '-')}
                    ${tx.reference ? `<span class="ref-sub">Ref: ${escapeHtml(tx.reference)}</span>` : ''}
                  </td>
                  <td class="num ${tx.drAmount > 0 ? 'amt-dr' : ''}">
                    ${tx.drAmount > 0 ? escapeHtml(formatInr(tx.drAmount)) : '-'}
                  </td>
                  <td class="num ${tx.crAmount > 0 ? 'amt-cr' : ''}">
                    ${tx.crAmount > 0 ? escapeHtml(formatInr(tx.crAmount)) : '-'}
                  </td>
                  <td class="num">${balDisplay}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="2">एकूण (${payload.transactions.length} व्यवहार)</td>
            <td class="num">${escapeHtml(formatInr(totalDebit))}</td>
            <td class="num">${escapeHtml(formatInr(totalCredit))}</td>
            <td class="num">${escapeHtml(formatInr(payload.currentBalance))}</td>
          </tr>
        </tfoot>
      </table>
    `;

  return `
    <!DOCTYPE html>
    <html lang="mr">
      <head>
        <meta charset="UTF-8" />
        <title>Passbook Statement</title>
        <style>${BASE_PDF_CSS}</style>
      </head>
      <body>
        <div class="header-banner">
          <div class="header-top">
            <div>
              <div class="sanstha-name">${sanstha}</div>
              <div class="doc-subtitle">डिजिटल पासबुक व खाते स्टेटमेंट • ${productLabel}</div>
            </div>
            <div class="gen-meta">
              <div><strong>जनरेट दिनांक:</strong> ${generatedAt}</div>
              ${payload.branchName ? `<div><strong>शाखा:</strong> ${escapeHtml(payload.branchName)}</div>` : ''}
            </div>
          </div>
        </div>

        <div class="info-card">
          <table class="info-grid">
            <tr>
              <td class="info-label">खातेदार नाव:</td>
              <td class="info-val">${escapeHtml(payload.customerName || '-')}</td>
              <td class="info-label">खाते क्रमांक:</td>
              <td class="info-val">${accNo}${payload.oldAccountNo ? ` (जुना #${escapeHtml(payload.oldAccountNo)})` : ''}</td>
            </tr>
            <tr>
              <td class="info-label">खाते प्रकार / योजना:</td>
              <td class="info-val">${escapeHtml(payload.schemeName || getProductLabelMr(payload.productType))}</td>
              <td class="info-label">CIF / सभासद क्र.:</td>
              <td class="info-val">${escapeHtml(payload.cifNo || '-')}${payload.memberNo ? ` • ${escapeHtml(payload.memberNo)}` : ''}</td>
            </tr>
            <tr>
              <td class="info-label">स्टेटमेंट कालावधी:</td>
              <td class="info-val">${escapeHtml(payload.periodLabel || 'सर्व उपलब्ध व्यवहार')}</td>
              <td class="info-label">${payload.interestRate && payload.interestRate > 0 ? 'व्याजदर:' : 'एकूण नोंदी:'}</td>
              <td class="info-val">${payload.interestRate && payload.interestRate > 0 ? `${escapeHtml(payload.interestRate)}% वार्षिक` : `${payload.transactions.length} व्यवहार`}</td>
            </tr>
          </table>
        </div>

        <div class="kpi-row">
          <div class="kpi-box accent-green">
            <div class="kpi-label">एकूण जमा (Total Credit)</div>
            <div class="kpi-val" style="color:#15803D;">${escapeHtml(formatInr(totalCredit))}</div>
          </div>
          <div class="kpi-box accent-red">
            <div class="kpi-label">एकूण नावे (Total Debit)</div>
            <div class="kpi-val" style="color:#B91C1C;">${escapeHtml(formatInr(totalDebit))}</div>
          </div>
          <div class="kpi-box accent-blue">
            <div class="kpi-label">${isLoan ? 'बाकी मुद्दल (Outstanding)' : 'चालू शिल्लक (Current Balance)'}</div>
            <div class="kpi-val" style="color:#1E3A8A;">${escapeHtml(formatInr(payload.currentBalance))}</div>
          </div>
        </div>

        <div class="section-title">खाते व्यवहार तपशील (Account Transactions Ledger)</div>
        ${txRowsHtml}

        <div class="footer-note">
          <span>हे संगणकीकृत डिजिटल पासबुक स्टेटमेंट आहे; यास प्रत्यक्ष स्वाक्षरीची आवश्यकता नाही.</span>
          <span>MindSpace SmartBanking</span>
        </div>
      </body>
    </html>
  `;
};

export const buildLoanStatementHtml = (payload: LoanStatementPdfPayload): string => {
  const { loan, due, transactions, schedule } = payload;
  const sanstha = escapeHtml(CONFIG.SANSTHA_NAME);
  const accNo = escapeHtml(cleanAccountNo(loan.accountNo || due?.accountNo) || '-');
  const generatedAt = escapeHtml(formatTodayStamp());

  const loanMethod = inferLoanCalculationMethod(
    loan.schemeName || due?.title,
    loan.calculationMethod || due?.calculationMethod,
    loan.totalInstallments
  );
  const methodLabel = escapeHtml(getLoanMethodLabelMr(loanMethod));
  const effRate = loan.interestRate || due?.interestRate || 0;
  const effPenalty = loan.penaltyInterestRate || due?.penaltyInterestRate || 0;
  const sanctioned = Number(loan.sanctionedAmount || 0);
  const outstanding = Number(loan.balance || 0);
  const regInterest = Number(due?.regularInterestDue ?? loan.accruedInterest ?? 0);
  const penalInterest = Number(due?.penalInterestDue ?? loan.penalInterest ?? 0);
  const totalInterestDue = regInterest + penalInterest;
  const dueAmount = Number(
    due?.amount || loan.totalPayableToday || loan.targetAmount || 0
  );
  const paidPrincipal = sanctioned > 0 ? Math.max(0, sanctioned - outstanding) : 0;

  const totalCredit = transactions.reduce((sum, tx) => sum + Number(tx.crAmount || 0), 0);
  const totalDebit = transactions.reduce((sum, tx) => sum + Number(tx.drAmount || 0), 0);

  const ledgerHtml =
    transactions.length === 0
      ? `<div class="empty-box">या कर्ज खात्याचे व्यवहार सध्या उपलब्ध नाहीत.</div>`
      : `
      <table class="ledger">
        <thead>
          <tr>
            <th style="width: 14%;">दिनांक</th>
            <th style="width: 42%;">तपशील / पावती क्र.</th>
            <th class="num" style="width: 14%;">नावे (Dr)</th>
            <th class="num" style="width: 15%;">जमा / भरणा (Cr)</th>
            <th class="num" style="width: 15%;">शिल्लक (Bal)</th>
          </tr>
        </thead>
        <tbody>
          ${transactions
            .map((tx) => {
              const balNum = Number(tx.balance || 0);
              const balDisplay = balNum > 0 ? escapeHtml(formatInr(balNum)) : '-';
              return `
                <tr>
                  <td>${escapeHtml(tx.date || '-')}</td>
                  <td>
                    ${escapeHtml(tx.narration || '-')}
                    ${tx.reference ? `<span class="ref-sub">Ref: ${escapeHtml(tx.reference)}</span>` : ''}
                  </td>
                  <td class="num ${tx.drAmount > 0 ? 'amt-dr' : ''}">
                    ${tx.drAmount > 0 ? escapeHtml(formatInr(tx.drAmount)) : '-'}
                  </td>
                  <td class="num ${tx.crAmount > 0 ? 'amt-cr' : ''}">
                    ${tx.crAmount > 0 ? escapeHtml(formatInr(tx.crAmount)) : '-'}
                  </td>
                  <td class="num">${balDisplay}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="2">एकूण व्यवहार (${transactions.length})</td>
            <td class="num">${escapeHtml(formatInr(totalDebit))}</td>
            <td class="num">${escapeHtml(formatInr(totalCredit))}</td>
            <td class="num">${escapeHtml(formatInr(outstanding))}</td>
          </tr>
        </tfoot>
      </table>
    `;

  const scheduleHtml =
    schedule.length === 0
      ? ''
      : `
      <div class="section-title">हप्ता परतफेड वेळापत्रक (Repayment / EMI Schedule — ${schedule.length} हप्ते)</div>
      <table class="ledger">
        <thead>
          <tr>
            <th style="width: 10%;">हप्ता #</th>
            <th style="width: 15%;">देय दिनांक</th>
            <th class="num" style="width: 16%;">मुद्दल भाग</th>
            <th class="num" style="width: 15%;">व्याज भाग</th>
            <th class="num" style="width: 16%;">एकूण हप्ता</th>
            <th style="width: 12%;">स्थिती</th>
            <th class="num" style="width: 16%;">उर्वरित शिल्लक</th>
          </tr>
        </thead>
        <tbody>
          ${schedule
            .map((row) => {
              const statusText =
                row.status === 'PAID'
                  ? 'भरला'
                  : row.status === 'OVERDUE'
                  ? 'थकीत'
                  : row.status === 'DUE'
                  ? 'पुढील देय'
                  : 'आगामी';
              const badgeCls =
                row.status === 'PAID'
                  ? 'badge-paid'
                  : row.status === 'OVERDUE'
                  ? 'badge-overdue'
                  : row.status === 'DUE'
                  ? 'badge-due'
                  : 'badge-upcoming';
              return `
                <tr>
                  <td>#${escapeHtml(row.installmentNo)}</td>
                  <td>${escapeHtml(row.dueDate || '-')}</td>
                  <td class="num">${escapeHtml(formatInr(row.principalPart))}</td>
                  <td class="num">${escapeHtml(formatInr(row.interestPart))}</td>
                  <td class="num" style="font-weight:700;">${escapeHtml(formatInr(row.emiAmount))}</td>
                  <td><span class="badge ${badgeCls}">${statusText}</span></td>
                  <td class="num">${escapeHtml(formatInr(row.remainingBalance))}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;

  return `
    <!DOCTYPE html>
    <html lang="mr">
      <head>
        <meta charset="UTF-8" />
        <title>Loan Statement</title>
        <style>${BASE_PDF_CSS}</style>
      </head>
      <body>
        <div class="header-banner">
          <div class="header-top">
            <div>
              <div class="sanstha-name">${sanstha}</div>
              <div class="doc-subtitle">कर्ज खाते स्टेटमेंट व परतफेड तपशील (Loan Account Statement)</div>
            </div>
            <div class="gen-meta">
              <div><strong>जनरेट दिनांक:</strong> ${generatedAt}</div>
              ${payload.branchName ? `<div><strong>शाखा:</strong> ${escapeHtml(payload.branchName)}</div>` : ''}
            </div>
          </div>
        </div>

        <div class="info-card">
          <table class="info-grid">
            <tr>
              <td class="info-label">कर्जदार नाव:</td>
              <td class="info-val">${escapeHtml(payload.customerName || '-')}</td>
              <td class="info-label">कर्ज खाते क्र.:</td>
              <td class="info-val">${accNo}</td>
            </tr>
            <tr>
              <td class="info-label">CIF / सभासद क्र.:</td>
              <td class="info-val">${escapeHtml(payload.cifNo || '-')}${payload.memberNo ? ` • ${escapeHtml(payload.memberNo)}` : ''}</td>
              <td class="info-label">कर्ज योजना:</td>
              <td class="info-val">${escapeHtml(loan.schemeName || due?.title || '-')}</td>
            </tr>
            <tr>
              <td class="info-label">व्याज गणना पद्धत:</td>
              <td class="info-val">${methodLabel}</td>
              <td class="info-label">व्याजदर / दंडव्याज:</td>
              <td class="info-val">${effRate > 0 ? `${escapeHtml(effRate)}% वार्षिक` : '-'}${effPenalty > 0 ? ` (+${escapeHtml(effPenalty)}% दंड)` : ''}</td>
            </tr>
            <tr>
              <td class="info-label">सुरुवात दिनांक:</td>
              <td class="info-val">${escapeHtml(loan.startDate || '-')}</td>
              <td class="info-label">${loanMethod === 'BULLET' ? 'देय / मुदत दिनांक:' : 'पुढील देय दिनांक:'}</td>
              <td class="info-val">${escapeHtml(loan.nextEmiDate || due?.dueDate || '-')}</td>
            </tr>
            ${
              payload.periodLabel
                ? `<tr>
                    <td class="info-label">कालावधी:</td>
                    <td class="info-val">${escapeHtml(payload.periodLabel)}</td>
                    <td class="info-label">खाते स्थिती:</td>
                    <td class="info-val">${escapeHtml(loan.status || 'Active')}</td>
                  </tr>`
                : ''
            }
          </table>
        </div>

        <div class="kpi-row">
          <div class="kpi-box accent-blue">
            <div class="kpi-label">मंजूर कर्ज (Sanctioned)</div>
            <div class="kpi-val" style="color:#1E3A8A;">${sanctioned > 0 ? escapeHtml(formatInr(sanctioned)) : '-'}</div>
          </div>
          <div class="kpi-box accent-red">
            <div class="kpi-label">बाकी मुद्दल (Outstanding)</div>
            <div class="kpi-val" style="color:#B91C1C;">${escapeHtml(formatInr(outstanding))}</div>
          </div>
          <div class="kpi-box accent-green">
            <div class="kpi-label">भरलेले मुद्दल / अर्जित व्याज</div>
            <div class="kpi-val" style="color:#15803D;font-size:12px;">
              ${sanctioned > 0 ? escapeHtml(formatInr(paidPrincipal)) : '-'}
              ${totalInterestDue > 0 ? ` • व्याज ${escapeHtml(formatInr(totalInterestDue))}` : ''}
            </div>
          </div>
          <div class="kpi-box accent-amber">
            <div class="kpi-label">${loanMethod === 'BULLET' ? 'आजचे देय / मुदतअंती' : 'देय / नियमित हप्ता'}</div>
            <div class="kpi-val" style="color:#92400E;">${dueAmount > 0 ? escapeHtml(formatInr(dueAmount)) : '-'}</div>
          </div>
        </div>

        <div class="section-title">कर्ज परतफेड व्यवहार तपशील (Loan Repayment Ledger)</div>
        ${ledgerHtml}

        ${scheduleHtml}

        <div class="footer-note">
          <span>हे संगणकीकृत डिजिटल कर्ज स्टेटमेंट आहे; व्याज व दंडव्याज संस्थेच्या नियमांनुसार प्रत्यक्ष भरण्याच्या दिनांकास अद्ययावत होऊ शकतात.</span>
          <span>MindSpace SmartBanking</span>
        </div>
      </body>
    </html>
  `;
};

const exportHtmlAsPdf = async (
  html: string,
  fileNameBase: string,
  action: PdfExportAction,
  dialogTitle: string
): Promise<{ uri?: string; action: PdfExportAction }> => {
  if (action === 'PRINT') {
    await Print.printAsync({ html });
    return { action: 'PRINT' };
  }

  const { uri } = await Print.printToFileAsync({ html, base64: false });
  const cleanName = `${sanitizeFileName(fileNameBase)}_${formatIsoDateFile()}.pdf`;
  let shareUri = uri;

  if (FileSystem.cacheDirectory) {
    const destUri = `${FileSystem.cacheDirectory}${cleanName}`;
    try {
      await FileSystem.deleteAsync(destUri, { idempotent: true });
      await FileSystem.copyAsync({ from: uri, to: destUri });
      shareUri = destUri;
    } catch {
      // Fallback to original generated URI if rename/copy fails
      shareUri = uri;
    }
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(shareUri, {
      mimeType: 'application/pdf',
      dialogTitle,
      UTI: 'com.adobe.pdf',
    });
    return { uri: shareUri, action: 'SHARE' };
  }

  await Print.printAsync({ html });
  return { uri: shareUri, action: 'PRINT' };
};

export const exportPassbookStatementPdf = async (
  payload: PassbookPdfPayload,
  action: PdfExportAction = 'SHARE'
) => {
  const html = buildPassbookStatementHtml(payload);
  const fileBase = `Passbook_${payload.productType || 'ACC'}_${cleanAccountNo(payload.accountNo)}`;
  const dialogTitle = `${getProductLabelMr(payload.productType)} स्टेटमेंट PDF`;
  return exportHtmlAsPdf(html, fileBase, action, dialogTitle);
};

export const exportLoanStatementPdf = async (
  payload: LoanStatementPdfPayload,
  action: PdfExportAction = 'SHARE'
) => {
  const html = buildLoanStatementHtml(payload);
  const fileBase = `Loan_Statement_${cleanAccountNo(payload.loan.accountNo || payload.due?.accountNo)}`;
  const dialogTitle = `कर्ज खाते स्टेटमेंट PDF (${cleanAccountNo(payload.loan.accountNo)})`;
  return exportHtmlAsPdf(html, fileBase, action, dialogTitle);
};

const numberToIndianWords = (rawAmount: number): string => {
  const amount = Math.round(Math.abs(Number(rawAmount) || 0));
  if (amount === 0) return 'Zero Rupees Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  };

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? `${ones[h]} Hundred` : ''}${h && rem ? ' ' : ''}${rem ? twoDigits(rem) : ''}`;
  };

  const parts: string[] = [];
  const crore = Math.floor(amount / 10000000);
  const lakh = Math.floor((amount % 10000000) / 100000);
  const thousand = Math.floor((amount % 100000) / 1000);
  const rest = amount % 1000;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `Rupees ${parts.join(' ')} Only`;
};

const calculateFdTenureLabel = (startDate?: string, maturityDate?: string | null): string => {
  const start = parseStatementDate(startDate);
  const end = parseStatementDate(maturityDate || undefined);
  if (!start || !end || end <= start) return '-';
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return '-';
  const months = Math.round(diffDays / 30.4375);
  if (months >= 12) {
    const yrs = Math.floor(months / 12);
    const remM = months % 12;
    return remM > 0
      ? `${yrs} वर्ष ${remM} महिने (${diffDays} दिवस)`
      : `${yrs} वर्ष (${diffDays} दिवस)`;
  }
  if (months >= 1) {
    return `${months} महिने (${diffDays} दिवस)`;
  }
  return `${diffDays} दिवस`;
};

export const buildFdCertificateHtml = (payload: FdCertificatePdfPayload): string => {
  const { fd } = payload;
  const sanstha = escapeHtml(CONFIG.SANSTHA_NAME);
  const accNo = escapeHtml(cleanAccountNo(fd.accountNo) || '-');
  const receiptNo = escapeHtml(cleanAccountNo(fd.receiptNo || fd.accountNo) || '-');
  const generatedAt = escapeHtml(formatTodayStamp());
  const principal = Number(fd.balance || 0);
  const hasMaturity = typeof fd.maturityAmount === 'number' && fd.maturityAmount > 0;
  const maturityVal = hasMaturity ? Number(fd.maturityAmount) : 0;
  const estInterest = hasMaturity && maturityVal > principal ? maturityVal - principal : 0;
  const rateDisplay = fd.interestRate && fd.interestRate > 0 ? `${fd.interestRate}% वार्षिक (p.a.)` : '-';
  const tenureLabel = calculateFdTenureLabel(fd.startDate, fd.maturityDate);
  const amountWords = numberToIndianWords(principal);
  const maturityWords = hasMaturity ? numberToIndianWords(maturityVal) : '';

  return `
    <!DOCTYPE html>
    <html lang="mr">
      <head>
        <meta charset="UTF-8" />
        <title>Fixed Deposit Certificate</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          * { box-sizing: border-box; }
          body {
            font-family: 'Noto Sans Devanagari', 'Roboto', 'Segoe UI', Arial, sans-serif;
            color: #0F172A;
            margin: 0;
            padding: 0;
            background: #FFFFFF;
          }
          .outer-frame {
            border: 3px solid #1E3A8A;
            padding: 5px;
            border-radius: 6px;
            position: relative;
            background: #FFFFFF;
          }
          .inner-frame {
            border: 1.5px solid #B45309;
            padding: 16px 18px;
            border-radius: 4px;
            position: relative;
            overflow: hidden;
          }
          .watermark {
            position: absolute;
            top: 46%;
            left: 50%;
            transform: translate(-50%, -50%) rotate(-28deg);
            font-size: 30px;
            font-weight: 800;
            color: rgba(30, 58, 138, 0.055);
            white-space: nowrap;
            pointer-events: none;
            z-index: 0;
          }
          .content {
            position: relative;
            z-index: 1;
          }
          .top-strip {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 9.5px;
            color: #475569;
            padding-bottom: 8px;
            border-bottom: 1px dashed #CBD5E1;
            margin-bottom: 10px;
          }
          .non-transfer-tag {
            background: #FEF3C7;
            color: #92400E;
            border: 1px solid #F59E0B;
            padding: 2px 8px;
            border-radius: 999px;
            font-weight: 800;
            font-size: 8.5px;
            letter-spacing: 0.4px;
          }
          .org-header {
            text-align: center;
            margin-bottom: 12px;
          }
          .org-name {
            font-size: 19px;
            font-weight: 900;
            color: #1E3A8A;
            margin: 0;
            letter-spacing: 0.3px;
          }
          .org-branch {
            font-size: 11px;
            color: #475569;
            font-weight: 700;
            margin-top: 3px;
          }
          .cert-ribbon {
            display: inline-block;
            margin-top: 9px;
            background: linear-gradient(90deg, #1E3A8A, #1D4ED8);
            color: #FEF3C7;
            padding: 6px 20px;
            border-radius: 999px;
            font-size: 12px;
            font-weight: 800;
            letter-spacing: 0.5px;
            border: 1px solid #F59E0B;
          }
          .meta-bar {
            display: flex;
            justify-content: space-between;
            background: #F8FAFC;
            border: 1px solid #CBD5E1;
            border-radius: 6px;
            padding: 8px 12px;
            margin-bottom: 12px;
            font-size: 10.5px;
          }
          .declaration-box {
            background: #FFFBEB;
            border-left: 3.5px solid #B45309;
            border-top: 1px solid #FDE68A;
            border-right: 1px solid #FDE68A;
            border-bottom: 1px solid #FDE68A;
            border-radius: 5px;
            padding: 10px 12px;
            font-size: 11px;
            line-height: 1.6;
            color: #1E293B;
            margin-bottom: 12px;
          }
          .highlight-grid {
            display: flex;
            gap: 8px;
            margin-bottom: 14px;
          }
          .hl-card {
            flex: 1;
            border: 1px solid #CBD5E1;
            border-radius: 7px;
            padding: 9px 10px;
            background: #FFFFFF;
          }
          .hl-card.navy {
            background: #EFF6FF;
            border-color: #93C5FD;
          }
          .hl-card.gold {
            background: #FFFBEB;
            border-color: #FCD34D;
          }
          .hl-card.green {
            background: #F0FDF4;
            border-color: #86EFAC;
          }
          .hl-label {
            font-size: 9px;
            color: #475569;
            font-weight: 700;
            text-transform: uppercase;
          }
          .hl-val {
            font-size: 14.5px;
            font-weight: 900;
            color: #0F172A;
            margin-top: 3px;
          }
          .hl-sub {
            font-size: 8.8px;
            color: #475569;
            margin-top: 2px;
            font-weight: 600;
          }
          .details-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 12px;
          }
          .details-table td {
            border: 1px solid #CBD5E1;
            padding: 6.5px 9px;
            font-size: 10.5px;
            vertical-align: top;
          }
          .details-table td.lbl {
            background: #F1F5F9;
            color: #334155;
            font-weight: 700;
            width: 22%;
          }
          .details-table td.val {
            color: #0F172A;
            font-weight: 700;
            width: 28%;
          }
          .words-row td.val {
            font-size: 10px;
            color: #1E3A8A;
          }
          .terms-box {
            border: 1px solid #E2E8F0;
            border-radius: 6px;
            padding: 9px 12px;
            background: #F8FAFC;
            margin-bottom: 16px;
          }
          .terms-title {
            font-size: 10px;
            font-weight: 800;
            color: #1E3A8A;
            margin-bottom: 4px;
          }
          .terms-list {
            margin: 0;
            padding-left: 16px;
            font-size: 9.2px;
            color: #475569;
            line-height: 1.5;
          }
          .sign-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            gap: 12px;
            margin-top: 14px;
            padding-top: 8px;
          }
          .sign-col {
            flex: 1;
            text-align: center;
          }
          .sign-line {
            border-top: 1px solid #475569;
            padding-top: 5px;
            margin-top: 30px;
            font-size: 9.8px;
            font-weight: 700;
            color: #1E293B;
          }
          .seal-box {
            flex: 1.1;
            border: 1.5px dashed #15803D;
            background: #F0FDF4;
            border-radius: 8px;
            padding: 8px 10px;
            text-align: center;
          }
          .seal-title {
            font-size: 9.5px;
            font-weight: 900;
            color: #166534;
            letter-spacing: 0.4px;
          }
          .seal-sub {
            font-size: 8.5px;
            color: #15803D;
            margin-top: 2px;
            font-weight: 600;
          }
          .cert-footer {
            margin-top: 12px;
            padding-top: 7px;
            border-top: 1px solid #CBD5E1;
            display: flex;
            justify-content: space-between;
            font-size: 8.8px;
            color: #64748B;
          }
        </style>
      </head>
      <body>
        <div class="outer-frame">
          <div class="inner-frame">
            <div class="watermark">${sanstha}</div>
            <div class="content">
              <div class="top-strip">
                <span><strong>CBS Digital Receipt</strong> • ${escapeHtml(fd.status || 'Active')}</span>
                <span class="non-transfer-tag">NON-TRANSFERABLE • अहस्तांतरणीय</span>
                <span><strong>जनरेट दि.:</strong> ${generatedAt}</span>
              </div>

              <div class="org-header">
                <div class="org-name">${sanstha}</div>
                <div class="org-branch">शाखा (Branch): ${escapeHtml(payload.branchName || 'मुख्य शाखा (Main Branch)')}</div>
                <div class="cert-ribbon">मुदत ठेव पावती / प्रमाणपत्र &nbsp;•&nbsp; FIXED DEPOSIT RECEIPT (FDR)</div>
              </div>

              <div class="meta-bar">
                <div><strong>पावती / प्रमाणपत्र क्र. (FDR No.):</strong> ${receiptNo}</div>
                <div><strong>ठेव खाते क्र. (A/c No.):</strong> ${accNo}</div>
                <div><strong>दिनांक (Date):</strong> ${escapeHtml(fd.startDate || '-')}</div>
              </div>

              <div class="declaration-box">
                प्रमाणित करण्यात येते की, श्री./श्रीमती <strong>${escapeHtml(payload.customerName || '-')}</strong>
                ${payload.cifNo ? ` (CIF: <strong>${escapeHtml(payload.cifNo)}</strong>${payload.memberNo ? `, सभासद क्र.: <strong>${escapeHtml(payload.memberNo)}</strong>` : ''})` : ''}
                यांचेकडून संस्थेच्या <strong>${escapeHtml(fd.schemeName || 'मुदत ठेव (Fixed Deposit)')}</strong> योजनेंतर्गत
                रक्कम <strong>${escapeHtml(formatInr(principal))}</strong>
                (<em>${escapeHtml(amountWords)}</em>) मुदत ठेव म्हणून खालील तपशील व अटींनुसार स्वीकारण्यात आली आहे.
              </div>

              <div class="highlight-grid">
                <div class="hl-card navy">
                  <div class="hl-label">ठेव मुद्दल (Principal)</div>
                  <div class="hl-val" style="color:#1E3A8A;">${escapeHtml(formatInr(principal))}</div>
                  <div class="hl-sub">सुरुवात: ${escapeHtml(fd.startDate || '-')}</div>
                </div>
                <div class="hl-card">
                  <div class="hl-label">व्याजदर (Interest Rate)</div>
                  <div class="hl-val" style="color:#0F172A;">${fd.interestRate && fd.interestRate > 0 ? `${escapeHtml(fd.interestRate)}%` : '-'}</div>
                  <div class="hl-sub">कालावधी: ${escapeHtml(tenureLabel)}</div>
                </div>
                <div class="hl-card gold">
                  <div class="hl-label">मॅच्युरिटी रक्कम (Maturity)</div>
                  <div class="hl-val" style="color:#B45309;">${hasMaturity ? escapeHtml(formatInr(maturityVal)) : '-'}</div>
                  <div class="hl-sub">मुदतपूर्ती: ${escapeHtml(fd.maturityDate || '-')}</div>
                </div>
                <div class="hl-card green">
                  <div class="hl-label">अंदाजित व्याज (Interest)</div>
                  <div class="hl-val" style="color:#15803D;">${estInterest > 0 ? escapeHtml(formatInr(estInterest)) : '-'}</div>
                  <div class="hl-sub">Auto-Renew: ${fd.autoRenew ? 'चालू' : 'बंद'}</div>
                </div>
              </div>

              <table class="details-table">
                <tr>
                  <td class="lbl">खातेदार नाव (Depositor)</td>
                  <td class="val">${escapeHtml(payload.customerName || '-')}</td>
                  <td class="lbl">CIF / सभासद क्र.</td>
                  <td class="val">${escapeHtml(payload.cifNo || '-')}${payload.memberNo ? ` • ${escapeHtml(payload.memberNo)}` : ''}</td>
                </tr>
                <tr>
                  <td class="lbl">ठेव योजना (Scheme)</td>
                  <td class="val">${escapeHtml(fd.schemeName || '-')}</td>
                  <td class="lbl">ठेव खाते क्र. (A/c No.)</td>
                  <td class="val">${accNo}${fd.oldAccountNo ? ` (जुना #${escapeHtml(fd.oldAccountNo)})` : ''}</td>
                </tr>
                <tr>
                  <td class="lbl">पावती क्रमांक (Receipt No.)</td>
                  <td class="val">${receiptNo}</td>
                  <td class="lbl">खाते स्थिती (Status)</td>
                  <td class="val">${escapeHtml(fd.status || 'Active')}</td>
                </tr>
                <tr>
                  <td class="lbl">ठेव दिनांक (Deposit Date)</td>
                  <td class="val">${escapeHtml(fd.startDate || '-')}</td>
                  <td class="lbl">मुदतपूर्ती दिनांक (Maturity)</td>
                  <td class="val">${escapeHtml(fd.maturityDate || '-')}</td>
                </tr>
                <tr>
                  <td class="lbl">व्याजदर (Rate of Interest)</td>
                  <td class="val">${escapeHtml(rateDisplay)}</td>
                  <td class="lbl">कालावधी (Tenure)</td>
                  <td class="val">${escapeHtml(tenureLabel)}</td>
                </tr>
                <tr>
                  <td class="lbl">वारसदार (Nominee)</td>
                  <td class="val">${escapeHtml(fd.nomineeName || 'नोंदणीकृत (Registered)')}</td>
                  <td class="lbl">स्वयंचलित नूतनीकरण</td>
                  <td class="val">${fd.autoRenew ? 'चालू (Auto-Renew Enabled)' : 'बंद (Manual)'}</td>
                </tr>
                <tr class="words-row">
                  <td class="lbl">ठेव रक्कम अक्षरी</td>
                  <td class="val" colspan="3">${escapeHtml(amountWords)}</td>
                </tr>
                ${
                  maturityWords
                    ? `<tr class="words-row">
                        <td class="lbl">मॅच्युरिटी रक्कम अक्षरी</td>
                        <td class="val" colspan="3">${escapeHtml(maturityWords)}</td>
                      </tr>`
                    : ''
                }
              </table>

              <div class="terms-box">
                <div class="terms-title">महत्त्वाच्या नियम व अटी (Terms &amp; Conditions):</div>
                <ol class="terms-list">
                  <li>ही मुदत ठेव पावती अहस्तांतरणीय (Non-Transferable) असून फक्त नोंदणीकृत खातेदार / वारसदारास देय राहील.</li>
                  <li>मुदतपूर्तीनंतर रक्कम मिळण्यासाठी किंवा नूतनीकरणासाठी मूळ ओळखपत्रासह संबंधित शाखेशी संपर्क साधावा.</li>
                  <li>मुदतपूर्व ठेव बंद केल्यास संस्थेच्या प्रचलित नियमांनुसार व्याजदर व कपात लागू राहील.</li>
                  <li>सदर मुदत ठेवीवर संस्थेच्या नियमांनुसार ठेव तारण कर्ज (Loan Against FD) सुविधा उपलब्ध राहील.</li>
                </ol>
              </div>

              <div class="sign-row">
                <div class="sign-col">
                  <div class="sign-line">तयार करणार / लिपिक<br /><span style="font-weight:500;font-size:8.5px;color:#64748B;">Prepared / Checked By</span></div>
                </div>
                <div class="seal-box">
                  <div class="seal-title">✓ DIGITALLY VERIFIED FDR</div>
                  <div class="seal-sub">Core Banking System Record</div>
                  <div class="seal-sub">जनरेट: ${generatedAt}</div>
                </div>
                <div class="sign-col">
                  <div class="sign-line">शाखा व्यवस्थापक / अधिकृत स्वाक्षरी<br /><span style="font-weight:500;font-size:8.5px;color:#64748B;">Branch Manager / Authorised Signatory</span></div>
                </div>
              </div>

              <div class="cert-footer">
                <span>हे संगणकीकृत डिजिटल मुदत ठेव प्रमाणपत्र (e-FDR) आहे. मूळ स्वाक्षरीकृत प्रतीसाठी शाखेशी संपर्क साधावा.</span>
                <span>MindSpace SmartBanking</span>
              </div>
            </div>
          </div>
        </div>
      </body>
    </html>
  `;
};

export const exportFdCertificatePdf = async (
  payload: FdCertificatePdfPayload,
  action: PdfExportAction = 'SHARE'
) => {
  const html = buildFdCertificateHtml(payload);
  const idPart = cleanAccountNo(payload.fd.receiptNo || payload.fd.accountNo);
  const fileBase = `FD_Certificate_${idPart}`;
  const dialogTitle = `मुदत ठेव प्रमाणपत्र PDF (${idPart})`;
  return exportHtmlAsPdf(html, fileBase, action, dialogTitle);
};

export const buildLoanApplicationHtml = (payload: LoanApplicationPdfPayload): string => {
  const sanstha = escapeHtml(CONFIG.SANSTHA_NAME);
  const generatedAt = escapeHtml(formatTodayStamp());
  const amount = Number(payload.amount || 0);
  const amountWords = amount > 0 ? numberToIndianWords(amount) : '';

  const rowsHtml = payload.details
    .reduce<string[]>((acc, item, idx, arr) => {
      if (idx % 2 === 0) {
        const next = arr[idx + 1];
        acc.push(`
          <tr>
            <td class="lbl">${escapeHtml(item.label)}</td>
            <td class="val">${escapeHtml(item.value)}</td>
            <td class="lbl">${next ? escapeHtml(next.label) : ''}</td>
            <td class="val">${next ? escapeHtml(next.value) : ''}</td>
          </tr>
        `);
      }
      return acc;
    }, [])
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="mr">
      <head>
        <meta charset="UTF-8" />
        <title>Loan Application Form</title>
        <style>
          ${BASE_PDF_CSS}
          .app-box {
            border: 2px solid #1E3A8A;
            border-radius: 8px;
            padding: 14px 16px;
          }
          table.app-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 12px;
          }
          table.app-table td {
            border: 1px solid #CBD5E1;
            padding: 6px 8px;
            font-size: 10.5px;
            vertical-align: top;
          }
          table.app-table td.lbl {
            background: #F1F5F9;
            color: #334155;
            font-weight: 700;
            width: 22%;
          }
          table.app-table td.val {
            color: #0F172A;
            font-weight: 700;
            width: 28%;
          }
          .decl-card {
            background: #F8FAFC;
            border: 1px solid #CBD5E1;
            border-left: 3.5px solid #1E3A8A;
            border-radius: 5px;
            padding: 9px 11px;
            font-size: 10px;
            line-height: 1.55;
            margin-bottom: 14px;
          }
          .office-box {
            border: 1.5px dashed #64748B;
            border-radius: 6px;
            padding: 10px 12px;
            margin-top: 12px;
            background: #FAFAFA;
          }
          .sign-grid {
            display: flex;
            justify-content: space-between;
            gap: 16px;
            margin-top: 28px;
          }
          .sign-col {
            flex: 1;
            text-align: center;
            border-top: 1px solid #475569;
            padding-top: 5px;
            font-size: 9.8px;
            font-weight: 700;
            color: #1E293B;
          }
        </style>
      </head>
      <body>
        <div class="app-box">
          <div class="header-banner" style="margin-bottom: 10px;">
            <div class="header-top">
              <div>
                <div class="sanstha-name">${sanstha}</div>
                <div class="doc-subtitle">कर्ज मागणी अर्ज (ONLINE LOAN APPLICATION FORM)</div>
              </div>
              <div class="gen-meta">
                <div><strong>अर्ज क्र.:</strong> ${escapeHtml(payload.referenceNo || '-')}</div>
                <div><strong>दिनांक:</strong> ${escapeHtml(payload.createdAt || generatedAt)}</div>
                <div><strong>स्थिती:</strong> ${escapeHtml(payload.status || 'PENDING')}</div>
              </div>
            </div>
          </div>

          <div class="section-title" style="margin-top: 4px;">१. अर्जदार तपशील (Applicant KYC Details)</div>
          <table class="app-table">
            <tr>
              <td class="lbl">अर्जदाराचे पूर्ण नाव</td>
              <td class="val">${escapeHtml(payload.customerName || '-')}</td>
              <td class="lbl">CIF / सभासद क्र.</td>
              <td class="val">${escapeHtml(payload.cifNo || '-')}${payload.memberNo ? ` • ${escapeHtml(payload.memberNo)}` : ''}</td>
            </tr>
            <tr>
              <td class="lbl">मोबाईल क्रमांक</td>
              <td class="val">${escapeHtml(payload.mobileNo || '-')}</td>
              <td class="lbl">शाखा (Branch)</td>
              <td class="val">${escapeHtml(payload.branchName || 'मुख्य शाखा')}</td>
            </tr>
            <tr>
              <td class="lbl">अर्जाचा विषय</td>
              <td class="val">${escapeHtml(payload.title || 'नवीन कर्ज अर्ज')}</td>
              <td class="lbl">मागितलेली कर्ज रक्कम</td>
              <td class="val" style="color:#1E3A8A;font-size:12px;">${amount > 0 ? escapeHtml(formatInr(amount)) : '-'}</td>
            </tr>
            ${
              amountWords
                ? `<tr>
                    <td class="lbl">रक्कम अक्षरी</td>
                    <td class="val" colspan="3" style="color:#1E3A8A;">${escapeHtml(amountWords)}</td>
                  </tr>`
                : ''
            }
          </table>

          <div class="section-title">२. कर्ज मागणी व तारण / जामीनदार तपशील (Loan &amp; Security Details)</div>
          <table class="app-table">
            ${rowsHtml || '<tr><td colspan="4" style="text-align:center;color:#64748B;">तपशील उपलब्ध नाही.</td></tr>'}
          </table>

          <div class="decl-card">
            <strong>अर्जदाराची घोषणा (Applicant Declaration):</strong><br />
            मी/आम्ही याद्वारे घोषित करतो की, वरील सर्व माहिती माझ्या/आमच्या माहितीनुसार खरी व अचूक आहे. संस्थेच्या कर्ज धोरण, व्याजदर, दंडव्याज व परतफेड अटी मला/आम्हाला पूर्णपणे मान्य असून वेळेवर हप्ते भरण्याची जबाबदारी मी/आम्ही घेतो.
          </div>

          <div class="sign-grid">
            <div class="sign-col">अर्जदाराची स्वाक्षरी<br /><span style="font-weight:500;font-size:8.5px;color:#64748B;">Applicant Signature</span></div>
            <div class="sign-col">जामीनदाराची स्वाक्षरी<br /><span style="font-weight:500;font-size:8.5px;color:#64748B;">Guarantor Signature</span></div>
            <div class="sign-col">शाखा व्यवस्थापक / तपासणीस<br /><span style="font-weight:500;font-size:8.5px;color:#64748B;">Branch Manager</span></div>
          </div>

          <div class="office-box">
            <div style="font-size:10px;font-weight:800;color:#1E3A8A;margin-bottom:5px;">फक्त कार्यालयीन वापरासाठी (For Office / CBS Use Only)</div>
            <div style="font-size:9.5px;color:#475569;line-height:1.8;">
              मंजूर कर्ज रक्कम: ₹ ________________ &nbsp;&nbsp;|&nbsp;&nbsp; व्याजदर: ______% &nbsp;&nbsp;|&nbsp;&nbsp; कालावधी: ______ महिने<br />
              ठराव क्र. / दिनांक: ______________________ &nbsp;&nbsp;|&nbsp;&nbsp; कर्ज खाते क्र.: ______________________
            </div>
          </div>

          <div class="footer-note">
            <span>MindSpace SmartBanking Digital Loan Application • जनरेट: ${generatedAt}</span>
            <span>Ref: ${escapeHtml(payload.referenceNo || '-')}</span>
          </div>
        </div>
      </body>
    </html>
  `;
};

export const exportLoanApplicationPdf = async (
  payload: LoanApplicationPdfPayload,
  action: PdfExportAction = 'SHARE'
) => {
  const html = buildLoanApplicationHtml(payload);
  const fileBase = `Loan_Application_${cleanAccountNo(payload.referenceNo || payload.cifNo || 'REQ')}`;
  const dialogTitle = `कर्ज मागणी अर्ज PDF (${payload.referenceNo || ''})`;
  return exportHtmlAsPdf(html, fileBase, action, dialogTitle);
};

export const buildCollectionReceiptHtml = (
  receipt: CollectionRecord,
  oldAccountNo?: string
): string => {
  const sanstha = escapeHtml(CONFIG.SANSTHA_NAME);
  const prodTitle =
    receipt.productTitle ||
    (receipt.productType === 'LOAN'
      ? 'कर्ज हप्ता वसुली (Loan EMI)'
      : receipt.productType === 'SAVING'
      ? 'बचत ठेव (Saving Deposit)'
      : receipt.productType === 'RD'
      ? 'आवर्ती ठेव (RD Installment)'
      : 'दैनिक पिग्मी ठेव (Pigmy Deposit)');
  const accNo = escapeHtml(cleanAccountNo(receipt.accountNumber) || '-');
  const oldNo = escapeHtml(oldAccountNo || receipt.oldAccountNo || '');
  const amountWords = numberToIndianWords(receipt.amount);
  const isSynced = receipt.syncStatus === 'SYNCED';
  const generatedAt = escapeHtml(formatTodayStamp());

  const extraRows: string[] = [];
  if (receipt.productType === 'LOAN') {
    if ((receipt.overdueInterestCollected ?? 0) > 0) {
      extraRows.push(
        `<tr><td class="lbl">दंडव्याज जमा (Penal Interest)</td><td class="val">${escapeHtml(formatInr(receipt.overdueInterestCollected))}</td></tr>`
      );
    }
    extraRows.push(
      `<tr><td class="lbl">नियमित व्याज जमा (Interest)</td><td class="val">${escapeHtml(formatInr(receipt.regularInterestCollected ?? 0))}</td></tr>`,
      `<tr><td class="lbl">मुद्दल जमा (Principal)</td><td class="val">${escapeHtml(formatInr(receipt.principalCollected ?? 0))}</td></tr>`
    );
    if (receipt.newPrincipalBalance !== undefined) {
      extraRows.push(
        `<tr><td class="lbl">उर्वरित मुद्दल (New Principal)</td><td class="val" style="color:#B91C1C;">${escapeHtml(formatInr(receipt.newPrincipalBalance))}</td></tr>`
      );
    }
  } else if (receipt.productType === 'RD') {
    if (receipt.paidInstallments !== undefined) {
      extraRows.push(
        `<tr><td class="lbl">भरलेला हप्ता क्र.</td><td class="val">#${escapeHtml(receipt.paidInstallments)}</td></tr>`
      );
    }
    if (receipt.totalDepositedAmount !== undefined) {
      extraRows.push(
        `<tr><td class="lbl">एकूण जमा ठेव</td><td class="val" style="color:#15803D;">${escapeHtml(formatInr(receipt.totalDepositedAmount))}</td></tr>`
      );
    }
  } else if (receipt.newBalance !== undefined) {
    extraRows.push(
      `<tr><td class="lbl">नवीन शिल्लक (New Balance)</td><td class="val" style="color:#15803D;">${escapeHtml(formatInr(receipt.newBalance))}</td></tr>`
    );
  }

  return `
    <!DOCTYPE html>
    <html lang="mr">
      <head>
        <meta charset="UTF-8" />
        <title>Collection Receipt</title>
        <style>
          @page { size: A4 portrait; margin: 14mm; }
          * { box-sizing: border-box; }
          body {
            font-family: 'Noto Sans Devanagari', 'Roboto', 'Segoe UI', Arial, sans-serif;
            color: #0F172A;
            margin: 0;
            padding: 0;
          }
          .receipt-card {
            max-width: 560px;
            margin: 0 auto;
            border: 2px solid #1E3A8A;
            border-radius: 10px;
            overflow: hidden;
          }
          .top-head {
            background: #1E3A8A;
            color: #FFFFFF;
            padding: 14px 18px;
            text-align: center;
          }
          .top-head h1 { margin: 0; font-size: 17px; font-weight: 800; }
          .top-head .sub { font-size: 11px; color: #DBEAFE; margin-top: 3px; font-weight: 600; }
          .amt-band {
            background: #F0FDF4;
            border-bottom: 1.5px dashed #86EFAC;
            padding: 14px 18px;
            text-align: center;
          }
          .amt-val { font-size: 26px; font-weight: 900; color: #15803D; margin: 4px 0; }
          .amt-words { font-size: 10px; color: #166534; font-weight: 700; }
          .sync-pill {
            display: inline-block;
            margin-top: 6px;
            padding: 2px 10px;
            border-radius: 999px;
            font-size: 9.5px;
            font-weight: 800;
            background: ${isSynced ? '#DCFCE7' : '#FEF3C7'};
            color: ${isSynced ? '#166534' : '#92400E'};
          }
          table.rc-table {
            width: 100%;
            border-collapse: collapse;
          }
          table.rc-table td {
            padding: 7.5px 14px;
            border-bottom: 1px solid #E2E8F0;
            font-size: 11px;
          }
          table.rc-table td.lbl {
            color: #475569;
            font-weight: 600;
            width: 44%;
            background: #F8FAFC;
          }
          table.rc-table td.val {
            color: #0F172A;
            font-weight: 800;
            text-align: right;
          }
          .rc-foot {
            padding: 10px 14px;
            background: #F8FAFC;
            font-size: 9.2px;
            color: #64748B;
            display: flex;
            justify-content: space-between;
          }
        </style>
      </head>
      <body>
        <div class="receipt-card">
          <div class="top-head">
            <h1>${sanstha}</h1>
            <div class="sub">अधिकृत डिजिटल वसुली ई-पावती • ${escapeHtml(prodTitle)}</div>
          </div>
          <div class="amt-band">
            <div style="font-size:10px;color:#475569;font-weight:700;">स्वीकारलेली रक्कम (Amount Collected)</div>
            <div class="amt-val">${escapeHtml(formatInr(receipt.amount))}</div>
            <div class="amt-words">${escapeHtml(amountWords)}</div>
            <div class="sync-pill">${isSynced ? '✓ CBS सर्व्हरवर नोंदवले (VERIFIED)' : '⏳ ऑफलाइन जतन (PENDING SYNC)'}</div>
          </div>
          <table class="rc-table">
            <tr><td class="lbl">पावती / व्हाउचर क्र.</td><td class="val" style="color:#1E3A8A;">${escapeHtml(receipt.voucherNo || receipt.receiptNo)}</td></tr>
            <tr><td class="lbl">खातेदार नाव</td><td class="val">${escapeHtml(receipt.customerName || '-')}</td></tr>
            <tr><td class="lbl">खाते क्रमांक</td><td class="val">${accNo}${oldNo ? ` (जुना #${oldNo})` : ''}</td></tr>
            ${extraRows.join('')}
            <tr><td class="lbl">पेमेंट मोड</td><td class="val">${escapeHtml(receipt.paymentMode)}</td></tr>
            <tr><td class="lbl">वसुली एजंट</td><td class="val">${escapeHtml(receipt.agentName || '-')}</td></tr>
            <tr><td class="lbl">दिनांक व वेळ</td><td class="val">${escapeHtml(receipt.timestamp || generatedAt)}</td></tr>
            ${receipt.notes || receipt.remarks ? `<tr><td class="lbl">शेरा (Remarks)</td><td class="val">${escapeHtml(receipt.notes || receipt.remarks)}</td></tr>` : ''}
          </table>
          <div class="rc-foot">
            <span>संगणकीकृत डिजिटल ई-पावती • स्वाक्षरीची आवश्यकता नाही</span>
            <span>MindSpace SmartBanking</span>
          </div>
        </div>
      </body>
    </html>
  `;
};

export const exportCollectionReceiptPdf = async (
  receipt: CollectionRecord,
  action: PdfExportAction = 'SHARE',
  oldAccountNo?: string
) => {
  const html = buildCollectionReceiptHtml(receipt, oldAccountNo);
  const fileBase = `Receipt_${cleanAccountNo(receipt.voucherNo || receipt.receiptNo || 'COL')}`;
  const dialogTitle = `वसुली ई-पावती PDF (${receipt.receiptNo})`;
  return exportHtmlAsPdf(html, fileBase, action, dialogTitle);
};

export const buildAgentCollectionReportHtml = (
  report: CollectionReport,
  periodLabel: string,
  agentName: string
): string => {
  const sanstha = escapeHtml(CONFIG.SANSTHA_NAME);
  const generatedAt = escapeHtml(formatTodayStamp());
  const rows = report.collections || [];

  const tableHtml =
    rows.length === 0
      ? `<div class="empty-box">निवडलेल्या कालावधीत कोणतेही संकलन आढळले नाही.</div>`
      : `
      <table class="ledger">
        <thead>
          <tr>
            <th style="width: 14%;">दिनांक</th>
            <th style="width: 28%;">ग्राहक नाव</th>
            <th style="width: 22%;">खाते क्र.</th>
            <th style="width: 20%;">पावती क्र.</th>
            <th class="num" style="width: 16%;">रक्कम (₹)</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (c) => `
              <tr>
                <td>${escapeHtml(c.date || '-')}</td>
                <td>${escapeHtml(c.memberName || '-')}</td>
                <td>${escapeHtml(cleanAccountNo(c.accountNo) || '-')}</td>
                <td>${escapeHtml(c.receiptNo || '-')}</td>
                <td class="num amt-cr">${escapeHtml(formatInr(c.amount))}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="4">एकूण संकलन (${rows.length} पावत्या • ${report.uniqueAccountsCount || 0} खाती)</td>
            <td class="num">${escapeHtml(formatInr(report.totalCollectedAmount))}</td>
          </tr>
        </tfoot>
      </table>
    `;

  return `
    <!DOCTYPE html>
    <html lang="mr">
      <head>
        <meta charset="UTF-8" />
        <title>Agent Collection Report</title>
        <style>${BASE_PDF_CSS}</style>
      </head>
      <body>
        <div class="header-banner">
          <div class="header-top">
            <div>
              <div class="sanstha-name">${sanstha}</div>
              <div class="doc-subtitle">पिग्मी एजंट वसुली अहवाल (Agent Collection Report)</div>
            </div>
            <div class="gen-meta">
              <div><strong>जनरेट दिनांक:</strong> ${generatedAt}</div>
              <div><strong>एजंट:</strong> ${escapeHtml(agentName || '-')}</div>
            </div>
          </div>
        </div>
        <div class="info-card">
          <table class="info-grid">
            <tr>
              <td class="info-label">एजंट नाव:</td>
              <td class="info-val">${escapeHtml(agentName || '-')}</td>
              <td class="info-label">कालावधी:</td>
              <td class="info-val">${escapeHtml(periodLabel)} (${escapeHtml(report.fromDate)} ते ${escapeHtml(report.toDate)})</td>
            </tr>
          </table>
        </div>
        <div class="kpi-row">
          <div class="kpi-box accent-green">
            <div class="kpi-label">एकूण वसुली (Total Collected)</div>
            <div class="kpi-val" style="color:#15803D;">${escapeHtml(formatInr(report.totalCollectedAmount))}</div>
          </div>
          <div class="kpi-box accent-blue">
            <div class="kpi-label">एकूण पावत्या</div>
            <div class="kpi-val" style="color:#1E3A8A;">${escapeHtml(report.totalReceiptsCount)}</div>
          </div>
          <div class="kpi-box accent-amber">
            <div class="kpi-label">एकूण खाती</div>
            <div class="kpi-val" style="color:#92400E;">${escapeHtml(report.uniqueAccountsCount)}</div>
          </div>
        </div>
        <div class="section-title">संकलन तपशील (Collection Register)</div>
        ${tableHtml}
        <div class="footer-note">
          <span>एजंट स्वाक्षरी: ___________________ &nbsp;&nbsp;|&nbsp;&nbsp; शाखा व्यवस्थापक: ___________________</span>
          <span>MindSpace SmartBanking</span>
        </div>
      </body>
    </html>
  `;
};

export const exportAgentCollectionReportPdf = async (
  report: CollectionReport,
  periodLabel: string,
  agentName: string,
  action: PdfExportAction = 'SHARE'
) => {
  const html = buildAgentCollectionReportHtml(report, periodLabel, agentName);
  const fileBase = `Collection_Report_${report.fromDate}_${report.toDate}`;
  const dialogTitle = `एजंट वसुली अहवाल PDF (${periodLabel})`;
  return exportHtmlAsPdf(html, fileBase, action, dialogTitle);
};
