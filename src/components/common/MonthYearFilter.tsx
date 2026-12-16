import React from 'react';
import { MONTHS } from '@/utils/payslipMath';

interface MonthYearFilterProps {
  value: string; // 'YYYY-MM' or ''
  onChange: (nextPeriod: string) => void;
  startYear?: number;
  endYear?: number;
}

export const MonthYearFilter: React.FC<MonthYearFilterProps> = ({
  value,
  onChange,
  startYear = 2022,
  endYear = 2030,
}) => {
  const [selectedYear, selectedMonth] = value ? value.split('-') : ['', ''];

  const years: string[] = [];
  for (let y = endYear; y >= startYear; y--) {
    years.push(String(y));
  }

  const handleMonthChange = (month: string) => {
    if (!month) {
      onChange('');
      return;
    }
    const year = selectedYear || String(new Date().getFullYear());
    onChange(`${year}-${month}`);
  };

  const handleYearChange = (year: string) => {
    if (!year) {
      onChange('');
      return;
    }
    const month = selectedMonth || String(new Date().getMonth() + 1).padStart(2, '0');
    onChange(`${year}-${month}`);
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
      <select
        className="form-control"
        style={{ width: '145px' }}
        value={selectedMonth}
        onChange={(e) => handleMonthChange(e.target.value)}
        aria-label="Select Month"
      >
        <option value="">Select Month</option>
        {MONTHS.map((m, idx) => {
          const mm = String(idx + 1).padStart(2, '0');
          return (
            <option key={mm} value={mm}>
              {m}
            </option>
          );
        })}
      </select>

      <select
        className="form-control"
        style={{ width: '115px' }}
        value={selectedYear}
        onChange={(e) => handleYearChange(e.target.value)}
        aria-label="Select Year"
      >
        <option value="">Select Year</option>
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
};

