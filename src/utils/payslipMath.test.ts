import { describe, expect, it } from 'vitest';
import {
  amountInWords,
  buildSlipFields,
  calculatePayslip,
  daysInPeriod,
  type PayslipFormState,
} from './payslipMath';

const baseSample: PayslipFormState = {
  employee: 'Harshita Mehrotra',
  employeeId: 'Har25',
  joining: '2025-12-04',
  period: '2026-10',
  payDate: '2026-11-05',
  salary: '25000',
  paidDays: '31',
  basic: '100',
  hra: '0',
  incentive: '0',
  special: '0',
  crgc: '5',
  tds: '0',
  leave: '0',
  auditor: '0',
  crgcMode: 'rate',
  tdsMode: 'rate',
  leaveMode: 'rate',
  auditorMode: 'rate',
};

describe('payslipMath', () => {
  it('calculates exact calendar days for leap and non-leap months', () => {
    expect(daysInPeriod('2026-10')).toBe(31);
    expect(daysInPeriod('2024-02')).toBe(29);
    expect(daysInPeriod('2026-02')).toBe(28);
  });

  it('matches original PMI Solutions sample calculation', () => {
    const res = calculatePayslip(baseSample);
    expect(res.error).toBeUndefined();
    expect(res.gross).toBe(2500000); // ₹25,000.00 in paise
    expect(res.crgc).toBe(125000); // 5% = ₹1,250.00
    expect(res.deductions).toBe(125000);
    expect(res.net).toBe(2375000); // ₹23,750.00

    const fields = buildSlipFields(baseSample, res);
    expect(fields.period).toBe('October 2026');
    expect(fields.net).toBe('23,750');
    expect(fields.words).toBe('Twenty-Three Thousand Seven Hundred Fifty Rupees Only.');
  });

  it('prorates salary accurately for half days and distributes leftover paise', () => {
    const res = calculatePayslip({
      ...baseSample,
      salary: '30000',
      paidDays: '15.5',
      basic: '33.33',
      hra: '33.33',
      incentive: '33.34',
      special: '0',
    });
    expect(res.error).toBeUndefined();
    expect(res.gross).toBe(1500000);
    expect(res.basic + res.hra + res.incentive + res.special).toBe(res.gross);
  });

  it('rejects earnings percentages that do not sum to 100%', () => {
    const res = calculatePayslip({ ...baseSample, basic: '90' });
    expect(res.error).toContain('total 100%');
  });

  it('formats Indian currency in words including paise', () => {
    expect(amountInWords(10000050)).toBe('One Lakh Rupees and Fifty Paise Only.');
  });

  it('supports mixed % and fixed Rs earnings modes', () => {
    const res = calculatePayslip({
      ...baseSample,
      salary: '20000',
      paidDays: '31',
      basic: '100',
      basicMode: 'rate',
      hra: '0',
      hraMode: 'rate',
      incentive: '2500',
      incentiveMode: 'fixed',
      special: '500',
      specialMode: 'fixed',
    });
    expect(res.error).toBeUndefined();
    expect(res.basic).toBe(2000000);
    expect(res.incentive).toBe(250000);
    expect(res.special).toBe(50000);
    expect(res.gross).toBe(2300000);
    // CRGC 5% applies only to Basic (20,000), not Incentive (2,500) or Special (500)
    expect(res.crgc).toBe(100000);
  });
});

