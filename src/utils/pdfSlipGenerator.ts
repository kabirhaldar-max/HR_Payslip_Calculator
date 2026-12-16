import { jsPDF } from 'jspdf';
import { PMI_LOGO_DATA_URL } from '@/assets/pmiLogo';
import type { SlipFields } from './payslipMath';

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-').trim() || 'Employee';
}

export function buildPayslipPdfBlob(
  fields: SlipFields,
  companyAddress = '6th floor, S 11, Solitaire Corporate Park, Chakala, Andheri (East), Mumbai 400093.',
  footerText = 'This is a system-generated payslip and does not require a signature.'
): Blob {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 595.28
  const pageH = doc.internal.pageSize.getHeight(); // 841.89
  const left = 54;
  const contentW = pageW - left * 2;

  // Outer black line border around the salary slip
  doc.setDrawColor(17, 17, 17);
  doc.setLineWidth(1);
  doc.rect(28, 22, pageW - 56, pageH - 44);

  // Logo
  try {
    doc.addImage(PMI_LOGO_DATA_URL, 'PNG', left, 36, 86, 26);
  } catch {
    // Ignore if image fails in non-DOM test env
  }

  // Brand + Heading
  doc.setFont('times', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(0, 32, 96);
  doc.text('PMI', left, 78);
  const pmiW = doc.getTextWidth('PMI ');
  doc.setFont('times', 'normal');
  doc.setTextColor(255, 102, 0);
  doc.text('Solutions', left + pmiW, 78);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 32, 96);
  doc.text(`Salary Slip - ${fields.period}`, pageW - left, 78, { align: 'right' });

  // Address & Title
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(40, 40, 40);
  doc.text(companyAddress, pageW / 2, 104, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 32, 96);
  doc.text('PMI Solutions', pageW / 2, 124, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 20);
  doc.text(`SALARY SLIP - ${fields.period}`, pageW / 2, 140, { align: 'center' });

  // Info Table
  let y = 154;
  const colW = [contentW * 0.28, contentW * 0.25, contentW * 0.22, contentW * 0.25];
  const rowH = 20;

  // Header row (Navy #002060)
  doc.setFillColor(0, 32, 96);
  doc.rect(left, y, contentW, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('Employee Information', left + 6, y + 15);
  doc.text('Payroll Information', left + colW[0] + colW[1] + 6, y + 15);
  y += 24;

  const infoRows: [string, string, string, string][] = [
    ['Employee Name', fields.employee, 'Employee ID', fields.employeeId],
    ['Monthly CTC / Base', fields.salary, 'Pay Date', fields.payDate],
    ['Date of Joining', fields.joining, 'Pay Period', fields.period],
    ['Paid Days', fields.paidDays, 'Loss of Paydays', fields.unpaidDays],
  ];

  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 20);
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.5);

  for (const r of infoRows) {
    let x = left;
    r.forEach((cell, idx) => {
      doc.rect(x, y, colW[idx], rowH);
      doc.text(String(cell || '—').slice(0, 32), x + 5, y + 13);
      x += colW[idx];
    });
    y += rowH;
  }

  // Earnings & Deductions Heading
  y += 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 32, 96);
  doc.text('Earnings & ', left, y);
  const earnW = doc.getTextWidth('Earnings & ');
  doc.setTextColor(255, 102, 0);
  doc.text('Deductions', left + earnW, y);
  y += 10;

  const payCols = [contentW * 0.34, contentW * 0.16, contentW * 0.34, contentW * 0.16];
  doc.setFillColor(255, 102, 0);
  doc.rect(left, y, contentW, 22, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('Earnings', left + 6, y + 14);
  doc.text('Amount (Rs.)', left + payCols[0] + 6, y + 14);
  doc.text('Deductions', left + payCols[0] + payCols[1] + 6, y + 14);
  doc.text('Amount (Rs.)', left + payCols[0] + payCols[1] + payCols[2] + 6, y + 14);
  y += 22;

  const payRows: [string, string, string, string][] = [
    [`Basic Salary (for ${fields.paidDays} Days)`, fields.basic, 'CRGC Deduction', fields.crgc],
    ['HRA', fields.hra, 'TDS', fields.tds],
    ['Incentive', fields.incentive, 'Leave Penalty', fields.leave],
    ['Special Allowance', fields.special, 'Auditor Penalty', fields.auditor],
  ];
  if (fields.attendanceBonus) payRows.push(['Attendence Bonus', fields.attendanceBonus, '', '']);
  if (fields.spotIncentive) payRows.push(['Spot Incentive', fields.spotIncentive, '', '']);
  if (fields.performancePay) payRows.push(['Performance Pay', fields.performancePay, '', '']);
  if (fields.salaryDisputeDisbursement) {
    payRows.push(['Salary Dispute Disbursement', fields.salaryDisputeDisbursement, '', '']);
  }
  if (fields.ppQualityDeduction) payRows.push(['', '', 'Pp/Quality Deduction', fields.ppQualityDeduction]);
  if (fields.anyAdvance) payRows.push(['', '', 'Any Advance', fields.anyAdvance]);
  payRows.push(['Gross Earnings', fields.gross, 'Total Deductions', fields.deductions]);

  doc.setTextColor(20, 20, 20);
  payRows.forEach((r, rowIdx) => {
    doc.setFont('times', rowIdx === payRows.length - 1 ? 'bold' : 'normal');
    let x = left;
    r.forEach((cell, idx) => {
      doc.rect(x, y, payCols[idx], rowH);
      doc.text(String(cell || '0'), x + 5, y + 13);
      x += payCols[idx];
    });
    y += rowH;
  });

  // Salary Summary
  y += 26;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 32, 96);
  doc.text('Salary ', left, y);
  const salW = doc.getTextWidth('Salary ');
  doc.setTextColor(255, 102, 0);
  doc.text('Summary', left + salW, y);

  y += 18;
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 20, 20);
  doc.text(
    `Gross Salary: Rs. ${fields.gross}    |    Total Deductions: Rs. ${fields.deductions}    |    Net Payable: Rs. ${fields.net}`,
    left,
    y
  );

  y += 18;
  const wrappedWords = doc.splitTextToSize(`Amount in Words: ${fields.words}`, contentW);
  doc.text(wrappedWords, left, y);

  y += wrappedWords.length * 14 + 22;
  doc.setFontSize(9.5);
  doc.setTextColor(90, 90, 90);
  doc.text(footerText, left, y);

  return doc.output('blob');
}

export function downloadSinglePdfSlip(
  fields: SlipFields,
  employeeName: string,
  companyAddress?: string,
  footerText?: string
): void {
  const blob = buildPayslipPdfBlob(fields, companyAddress, footerText);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFileName(employeeName)} - ${sanitizeFileName(fields.period)}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export async function bulkSavePdfSlipsToFolder(
  items: { fields: SlipFields; employeeName: string }[],
  options?: {
    companyAddress?: string;
    footerText?: string;
    onProgress?: (done: number, total: number) => void;
  }
): Promise<{ savedCount: number; folderName: string; mode: 'folder' | 'download' }> {
  const win = window as DirectoryPickerWindow;
  const usedNames = new Map<string, number>();

  const uniquePdfName = (empName: string, period: string): string => {
    const base = `${sanitizeFileName(empName)} - ${sanitizeFileName(period)}`;
    const count = (usedNames.get(base.toLowerCase()) ?? 0) + 1;
    usedNames.set(base.toLowerCase(), count);
    return count === 1 ? `${base}.pdf` : `${base} (${count}).pdf`;
  };

  if (typeof win.showDirectoryPicker === 'function') {
    const dirHandle = await win.showDirectoryPicker({ mode: 'readwrite' });
    let done = 0;

    for (const item of items) {
      const fileName = uniquePdfName(item.employeeName, item.fields.period);
      const blob = buildPayslipPdfBlob(item.fields, options?.companyAddress, options?.footerText);
      const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      done++;
      options?.onProgress?.(done, items.length);
    }

    return { savedCount: done, folderName: dirHandle.name, mode: 'folder' };
  }

  // Fallback for browsers without File System Access API
  let done = 0;
  for (const item of items) {
    const fileName = uniquePdfName(item.employeeName, item.fields.period);
    const blob = buildPayslipPdfBlob(item.fields, options?.companyAddress, options?.footerText);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    done++;
    options?.onProgress?.(done, items.length);
  }

  return { savedCount: done, folderName: 'Downloads', mode: 'download' };
}

