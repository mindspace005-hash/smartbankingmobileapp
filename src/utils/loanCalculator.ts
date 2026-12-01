import { LoanCalculationMethod } from '../types';

export const normalizeLoanMethod = (raw?: string | null): LoanCalculationMethod | null => {
  if (!raw) return null;
  const u = String(raw).trim().toUpperCase();
  if (!u) return null;
  if (u.includes('BULLET') || u.includes('DEPOSIT') || u.includes('MATURITY') || u.includes('LUMP')) {
    return 'BULLET';
  }
  if (u.includes('DAILY') || u.includes('DAY')) {
    return 'DAILY_REDUCING';
  }
  if (u.includes('FLAT') || u.includes('SIMPLE')) {
    return 'FLAT_EMI';
  }
  if (u.includes('REDUC') || u.includes('EMI')) {
    return 'REDUCING_EMI';
  }
  return null;
};

export const inferLoanCalculationMethod = (
  schemeName?: string,
  explicitMethod?: string | null,
  totalInstallments?: number
): LoanCalculationMethod => {
  const explicit = normalizeLoanMethod(explicitMethod);
  if (explicit) return explicit;

  const s = String(schemeName || '').toLowerCase();
  if (
    s.includes('ठेव तारण') ||
    s.includes('मुदत ठेव') ||
    s.includes('सुवर्ण') ||
    s.includes('सोने') ||
    s.includes('deposit') ||
    s.includes('gold') ||
    s.includes('bullet') ||
    totalInstallments === 1
  ) {
    return 'BULLET';
  }
  if (s.includes('पिग्मी') || s.includes('दैनिक') || s.includes('कॅश क्रेडिट') || s.includes('daily') || s.includes('cc')) {
    return 'DAILY_REDUCING';
  }
  if (s.includes('सरळ') || s.includes('flat') || s.includes('पगारदार') || s.includes('salary')) {
    return 'FLAT_EMI';
  }
  return 'REDUCING_EMI';
};

export const getLoanMethodLabelMr = (method: LoanCalculationMethod): string => {
  switch (method) {
    case 'FLAT_EMI':
      return 'सरळ व्याज (Flat EMI)';
    case 'DAILY_REDUCING':
      return 'दैनंदिन व्याज (Daily)';
    case 'BULLET':
      return 'मुदतअंती एकरकमी (Bullet)';
    default:
      return 'घटती मुद्दल (Reducing EMI)';
  }
};

export const getLoanMethodShortTag = (method: LoanCalculationMethod): string => {
  switch (method) {
    case 'FLAT_EMI':
      return 'Flat EMI';
    case 'DAILY_REDUCING':
      return 'Daily Int.';
    case 'BULLET':
      return 'Bullet / एकरकमी';
    default:
      return 'Reducing EMI';
  }
};

export interface LoanSchemeCalcResult {
  method: LoanCalculationMethod;
  effectiveRate: number;
  primaryLabel: string;
  primaryValue: number;
  totalInterest: number;
  totalPayable: number;
  helperNote: string;
}

export const calculateLoanByScheme = (params: {
  principal: number;
  months: number;
  annualRate: number;
  method: LoanCalculationMethod;
}): LoanSchemeCalcResult => {
  const P = Math.max(0, Number(params.principal) || 0);
  const n = Math.max(1, Math.round(Number(params.months) || 1));
  const r = Math.max(0, Number(params.annualRate) || 0);
  const { method } = params;

  if (method === 'FLAT_EMI') {
    const totalInterest = Math.round((P * r * (n / 12)) / 100);
    const totalPayable = P + totalInterest;
    const emi = Math.round(totalPayable / n);
    return {
      method,
      effectiveRate: r,
      primaryLabel: 'मासिक हप्ता (Flat EMI)',
      primaryValue: emi,
      totalInterest,
      totalPayable,
      helperNote: `संपूर्ण ${n} महिन्यांसाठी सरळ व्याज पद्धतीनुसार समान हप्ता`,
    };
  }

  if (method === 'BULLET') {
    const days = Math.round(n * 30.4167);
    const totalInterest = Math.round((P * r * days) / 36500);
    const totalPayable = P + totalInterest;
    const monthlyInterest = Math.round((P * r) / 1200);
    return {
      method,
      effectiveRate: r,
      primaryLabel: `मुदतअंती एकूण देय (${n} महिने)`,
      primaryValue: totalPayable,
      totalInterest,
      totalPayable,
      helperNote: `अंदाजे मासिक व्याज ₹${monthlyInterest.toLocaleString('en-IN')} • मुदतअंती मुद्दल + व्याज`,
    };
  }

  if (method === 'DAILY_REDUCING') {
    const dailyInterest = Math.round((P * r) / 36500);
    const i = r / 1200;
    const emi =
      i > 0
        ? Math.round((P * i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1))
        : Math.round(P / n);
    const totalPayable = emi * n;
    const totalInterest = Math.max(0, totalPayable - P);
    return {
      method,
      effectiveRate: r,
      primaryLabel: 'अंदाजित मासिक हप्ता (Daily Reducing)',
      primaryValue: emi,
      totalInterest,
      totalPayable,
      helperNote: `सध्याच्या मुद्दलावर अंदाजे ₹${dailyInterest.toLocaleString('en-IN')}/दिवस व्याज`,
    };
  }

  // REDUCING_EMI
  const i = r / 1200;
  const emi =
    i > 0
      ? Math.round((P * i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1))
      : Math.round(P / n);
  const totalPayable = emi * n;
  const totalInterest = Math.max(0, totalPayable - P);
  return {
    method: 'REDUCING_EMI',
    effectiveRate: r,
    primaryLabel: 'अंदाजित मासिक हप्ता (Reducing EMI)',
    primaryValue: emi,
    totalInterest,
    totalPayable,
    helperNote: `दरमहा घटत्या मुद्दलावर ${r.toFixed(2)}% वार्षिक व्याजदर`,
  };
};

export const calculateLoanPaymentSplit = (params: {
  amount: number;
  outstandingPrincipal: number;
  annualRate?: number;
  penaltyRate?: number;
  daysSinceLastPaid?: number;
  overdueDays?: number;
  method?: LoanCalculationMethod;
}): {
  overdueInterestCollected: number;
  regularInterestCollected: number;
  principalCollected: number;
  newPrincipalBalance: number;
} => {
  const paid = Math.max(0, Number(params.amount) || 0);
  const principal = Math.max(0, Number(params.outstandingPrincipal) || 0);
  const rate = params.annualRate && params.annualRate > 0 ? params.annualRate : 12.5;
  const penalty = params.penaltyRate && params.penaltyRate > 0 ? params.penaltyRate : 0;
  const days = Math.max(1, params.daysSinceLastPaid ?? 30);
  const overdueDays = Math.max(0, params.overdueDays ?? 0);

  const accruedPenal =
    overdueDays > 0 && penalty > 0 ? Math.round((principal * penalty * overdueDays) / 36500) : 0;
  const accruedRegular = Math.round((principal * rate * days) / 36500);

  let remaining = paid;
  const overdueInterestCollected = Math.min(remaining, accruedPenal);
  remaining -= overdueInterestCollected;

  const regularInterestCollected = Math.min(remaining, accruedRegular);
  remaining -= regularInterestCollected;

  const principalCollected = Math.min(remaining, principal);
  const newPrincipalBalance = Math.max(0, principal - principalCollected);

  return {
    overdueInterestCollected,
    regularInterestCollected,
    principalCollected,
    newPrincipalBalance,
  };
};
