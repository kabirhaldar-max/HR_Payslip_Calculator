// Centralized Payslip Calculation Engine
// Preserves exact integer hundredths (paise) math from HR Payslip Calculator.html

export const EARNINGS_CONFIG = [
  ['basic', 'Basic salary'],
  ['hra', 'HRA'],
  ['incentive', 'Incentive'],
  ['special', 'Special allowance'],
] as const;

export const DEDUCTIONS_CONFIG = [
  ['crgc', 'CRGC deduction'],
  ['tds', 'TDS'],
  ['leave', 'Leave penalty'],
  ['auditor', 'Auditor penalty'],
] as const;

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const UNITS = [
  'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const currencyFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export interface PayslipFormState {
  employee: string;
  employeeId: string;
  joining: string;
  teamName?: string;
  status?: string;
  secondaryName?: string;
  salaryReleaseStatus?: string;
  leavePolicy?: string;
  holdAttritionProb?: string;
  period: string;
  payDate: string;
  salary: string;
  paidDays: string;
  basic: string;
  hra: string;
  incentive: string;
  special: string;
  basicMode?: 'rate' | 'fixed';
  hraMode?: 'rate' | 'fixed';
  incentiveMode?: 'rate' | 'fixed';
  specialMode?: 'rate' | 'fixed';
  attendanceBonus?: string;
  spotIncentive?: string;
  performancePay?: string;
  salaryDisputeDisbursement?: string;
  attendanceBonusMode?: 'rate' | 'fixed';
  spotIncentiveMode?: 'rate' | 'fixed';
  performancePayMode?: 'rate' | 'fixed';
  salaryDisputeDisbursementMode?: 'rate' | 'fixed';
  crgc: string;
  tds: string;
  leave: string;
  auditor: string;
  crgcMode: 'rate' | 'fixed';
  tdsMode: 'rate' | 'fixed';
  leaveMode: 'rate' | 'fixed';
  auditorMode: 'rate' | 'fixed';
  ppQualityDeduction?: string;
  anyAdvance?: string;
  ppQualityDeductionMode?: 'rate' | 'fixed';
  anyAdvanceMode?: 'rate' | 'fixed';
}

export interface PayslipCalculationResult {
  error?: string;
  salary: number;
  gross: number;
  paidDays: number;
  unpaidDays: number;
  calendarDays: number;
  basic: number;
  hra: number;
  incentive: number;
  special: number;
  attendanceBonus: number;
  spotIncentive: number;
  performancePay: number;
  salaryDisputeDisbursement: number;
  crgc: number;
  tds: number;
  leave: number;
  auditor: number;
  ppQualityDeduction: number;
  anyAdvance: number;
  deductions: number;
  net: number;
}

export function wordsForNumber(n: number): string {
  for (const [scale, name] of [
    [10000000, 'Crore'],
    [100000, 'Lakh'],
    [1000, 'Thousand'],
    [100, 'Hundred'],
  ] as const) {
    if (n >= scale) {
      const remainder = n % scale;
      return (
        wordsForNumber(Math.floor(n / scale)) +
        ' ' +
        name +
        (remainder ? ' ' + wordsForNumber(remainder) : '')
      );
    }
  }
  if (n < 20) return UNITS[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + UNITS[n % 10] : '');
}

export function amountInWords(paise: number): string {
  const whole = Math.floor(paise / 100);
  const part = paise % 100;
  const rupees = wordsForNumber(whole) + (whole === 1 ? ' Rupee' : ' Rupees');
  const fraction = part ? ' and ' + wordsForNumber(part) + (part === 1 ? ' Paisa' : ' Paise') : '';
  return rupees + fraction + ' Only.';
}

export function formatMoney(paise: number): string {
  return paise % 100
    ? (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : currencyFormatter.format(paise / 100);
}

export function formatRupees(paise: number): string {
  return '₹' + formatMoney(paise);
}

export function daysInPeriod(period: string): number {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return 0;
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function periodLabel(period: string): string {
  return daysInPeriod(period) ? `${MONTHS[Number(period.slice(-2)) - 1]} ${period.slice(0, 4)}` : '';
}

export function nextPayDate(period: string, defaultDay = 5): string {
  const [year, month] = period.split('-').map(Number);
  if (!daysInPeriod(period) || (year === 9999 && month === 12)) return '';
  const day = String(Math.min(Math.max(defaultDay, 1), 28)).padStart(2, '0');
  return `${String(year + (month === 12 ? 1 : 0)).padStart(4, '0')}-${String((month % 12) + 1).padStart(2, '0')}-${day}`;
}

export function hundredths(value: string | number): number {
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(String(value).trim());
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : NaN;
}

export function calculatePayslip(s: PayslipFormState): PayslipCalculationResult {
  const emptyError = (error: string): PayslipCalculationResult => ({
    error,
    salary: 0,
    gross: 0,
    paidDays: 0,
    unpaidDays: 0,
    calendarDays: 0,
    basic: 0,
    hra: 0,
    incentive: 0,
    special: 0,
    attendanceBonus: 0,
    spotIncentive: 0,
    performancePay: 0,
    salaryDisputeDisbursement: 0,
    crgc: 0,
    tds: 0,
    leave: 0,
    auditor: 0,
    ppQualityDeduction: 0,
    anyAdvance: 0,
    deductions: 0,
    net: 0,
  });

  const days = daysInPeriod(s.period);
  const paid = Number(s.paidDays);
  const salary = hundredths(s.salary);

  if (!days) return emptyError('Choose a valid pay period.');
  if (!s.salary || !Number.isSafeInteger(salary) || salary < 0 || salary > 99999999999) {
    return emptyError('Enter a monthly salary from ₹0 to ₹99,99,99,999.99, with up to two decimal places.');
  }
  if (!String(s.paidDays).trim() || !Number.isFinite(paid) || paid < 0 || paid > days || !Number.isInteger(paid * 2)) {
    return emptyError(`Enter paid days from 0 to ${days} in whole or half days.`);
  }

  const earnModes = EARNINGS_CONFIG.map(([key]) => s[`${key}Mode`] ?? 'rate');
  const allRateMode = earnModes.every((m) => m === 'rate');

  const rates = EARNINGS_CONFIG.map(([key], idx) => {
    const val = hundredths(s[key] || '0');
    const isFixed = earnModes[idx] === 'fixed';
    if (!Number.isSafeInteger(val) || val < 0 || val > (isFixed ? 99999999999 : 10000)) {
      return NaN;
    }
    return val;
  });

  if (rates.some((v) => !Number.isInteger(v))) {
    return emptyError('Enter valid earnings values (% from 0 to 100, or fixed amount in ₹).');
  }

  if (allRateMode) {
    const totalRate = rates.reduce((a, b) => a + b, 0);
    if (totalRate !== 10000) {
      return emptyError(`Earnings percentages total ${currencyFormatter.format(totalRate / 100)}%. Adjust them to total 100%.`);
    }
  }

  const extraEarnKeys = [
    ['attendanceBonus', 'Attendence Bonus'],
    ['spotIncentive', 'Spot Incentive'],
    ['performancePay', 'Performance Pay'],
    ['salaryDisputeDisbursement', 'Salary Dispute Last Month Disbursement'],
  ] as const;

  const extraDedKeys = [
    ['ppQualityDeduction', 'Pp/Quality Deduction'],
    ['anyAdvance', 'Any Advance'],
  ] as const;

  const proratedBase = Math.round((salary * (paid * 2)) / (days * 2));
  const result: PayslipCalculationResult = {
    salary,
    gross: 0,
    paidDays: paid,
    unpaidDays: days - paid,
    calendarDays: days,
    basic: 0,
    hra: 0,
    incentive: 0,
    special: 0,
    attendanceBonus: 0,
    spotIncentive: 0,
    performancePay: 0,
    salaryDisputeDisbursement: 0,
    crgc: 0,
    tds: 0,
    leave: 0,
    auditor: 0,
    ppQualityDeduction: 0,
    anyAdvance: 0,
    deductions: 0,
    net: 0,
  };

  if (allRateMode) {
    result.gross = proratedBase;
    // Distribute leftover paise to the largest fractional shares (Hamilton method)
    const shares = EARNINGS_CONFIG.map(([key], i) => {
      const weighted = proratedBase * rates[i];
      result[key] = Math.floor(weighted / 10000);
      return { key, remainder: weighted % 10000 };
    });
    const residual = proratedBase - shares.reduce((sum, { key }) => sum + result[key], 0);
    shares.sort((a, b) => b.remainder - a.remainder);
    for (let i = 0; i < residual; i++) {
      result[shares[i].key]++;
    }
  } else {
    EARNINGS_CONFIG.forEach(([key], i) => {
      result[key] = earnModes[i] === 'fixed' ? rates[i] : Math.round((proratedBase * rates[i]) / 10000);
      result.gross += result[key];
    });
  }

  for (const [key, label] of extraEarnKeys) {
    const raw = s[key] ?? '';
    const fixed = (s[`${key}Mode`] ?? 'fixed') === 'fixed';
    const val = raw.trim() === '' ? 0 : hundredths(raw);
    if (!Number.isSafeInteger(val) || val < 0 || val > (fixed ? 99999999999 : 10000)) {
      return emptyError(
        `Enter a valid ${label} ${fixed ? 'amount in rupees' : 'rate from 0 to 100%'}.`
      );
    }
    const amt = fixed ? val : Math.round((proratedBase * val) / 10000);
    result[key] = amt;
    result.gross += amt;
  }

  for (const [key, label] of DEDUCTIONS_CONFIG) {
    const value = hundredths(s[key]);
    const fixed = s[`${key}Mode`] === 'fixed';
    if (!Number.isSafeInteger(value) || value < 0 || value > (fixed ? 99999999999 : 10000)) {
      return emptyError(
        `Enter a valid ${label.toLowerCase()}${fixed ? ' in rupees' : ' rate from 0 to 100%'}, with up to two decimal places.`
      );
    }
    // Percentage-based deductions apply only to Basic Salary (excluding HRA, Incentive, Special Allowance)
    result[key] = fixed ? value : Math.round((result.basic * value) / 10000);
    result.deductions += result[key];
  }

  for (const [key, label] of extraDedKeys) {
    const raw = s[key] ?? '';
    const fixed = (s[`${key}Mode`] ?? 'fixed') === 'fixed';
    const val = raw.trim() === '' ? 0 : hundredths(raw);
    if (!Number.isSafeInteger(val) || val < 0 || val > (fixed ? 99999999999 : 10000)) {
      return emptyError(
        `Enter a valid ${label} ${fixed ? 'amount in rupees' : 'rate from 0 to 100%'}.`
      );
    }
    const amt = fixed ? val : Math.round((result.basic * val) / 10000);
    result[key] = amt;
    result.deductions += amt;
  }

  result.net = result.gross - result.deductions;
  if (result.net < 0) {
    return emptyError('Total deductions exceed gross earnings. Review the deduction amounts.');
  }
  return result;
}

export interface SlipFields {
  employee: string;
  employeeId: string;
  joining: string;
  payDate: string;
  year: string;
  month: string;
  period: string;
  paidDays: string;
  unpaidDays: string;
  words: string;
  wholeWords: string;
  currencyWords: string;
  salary: string;
  gross: string;
  deductions: string;
  net: string;
  basic: string;
  hra: string;
  incentive: string;
  special: string;
  attendanceBonus?: string;
  spotIncentive?: string;
  performancePay?: string;
  salaryDisputeDisbursement?: string;
  crgc: string;
  tds: string;
  leave: string;
  auditor: string;
  ppQualityDeduction?: string;
  anyAdvance?: string;
  teamName?: string;
  salaryReleaseStatus?: string;
}

export function buildSlipFields(s: PayslipFormState, totals: PayslipCalculationResult): SlipFields {
  const [year, monthNumber] = s.period.split('-');
  const month = MONTHS[Number(monthNumber) - 1] || '';
  const [jy, jm, jd] = (s.joining || '').split('-');
  const [py, pm, pd] = (s.payDate || '').split('-');
  const words = amountInWords(totals.net);
  const wholeWords = wordsForNumber(Math.floor(totals.net / 100));
  const currencyWords = words.slice(wholeWords.length + 1, -'Only.'.length);

  return {
    employee: s.employee.trim() || '—',
    employeeId: s.employeeId.trim() || '—',
    joining: jd ? `${jd} ${MONTHS[Number(jm) - 1]} ${jy}` : '—',
    payDate: pd ? [pd, pm, py].join('-') : '—',
    year,
    month,
    period: `${month} ${year}`,
    paidDays: String(totals.paidDays),
    unpaidDays: String(totals.unpaidDays),
    words,
    wholeWords,
    currencyWords,
    salary: formatMoney(totals.salary),
    gross: formatMoney(totals.gross),
    deductions: formatMoney(totals.deductions),
    net: formatMoney(totals.net),
    basic: formatMoney(totals.basic),
    hra: formatMoney(totals.hra),
    incentive: formatMoney(totals.incentive),
    special: formatMoney(totals.special),
    attendanceBonus: totals.attendanceBonus ? formatMoney(totals.attendanceBonus) : undefined,
    spotIncentive: totals.spotIncentive ? formatMoney(totals.spotIncentive) : undefined,
    performancePay: totals.performancePay ? formatMoney(totals.performancePay) : undefined,
    salaryDisputeDisbursement: totals.salaryDisputeDisbursement
      ? formatMoney(totals.salaryDisputeDisbursement)
      : undefined,
    crgc: formatMoney(totals.crgc),
    tds: formatMoney(totals.tds),
    leave: formatMoney(totals.leave),
    auditor: formatMoney(totals.auditor),
    ppQualityDeduction: totals.ppQualityDeduction ? formatMoney(totals.ppQualityDeduction) : undefined,
    anyAdvance: totals.anyAdvance ? formatMoney(totals.anyAdvance) : undefined,
    teamName: s.teamName?.trim() || undefined,
    salaryReleaseStatus: s.salaryReleaseStatus?.trim() || undefined,
  };
}

