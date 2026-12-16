import * as XLSX from 'xlsx';

export interface ParsedStagingRow {
  row_number: number;
  employee_code: string;
  has_explicit_code: boolean;
  team_name: string;
  employment_status: string;
  full_name: string;
  secondary_name: string;
  date_of_joining: string | null;
  monthly_ctc_paise: number;
  paid_days: number;
  basic_value: number;
  basic_mode: 'rate' | 'fixed';
  hra_value: number;
  hra_mode: 'rate' | 'fixed';
  incentive_value: number;
  incentive_mode: 'rate' | 'fixed';
  special_value: number;
  special_mode: 'rate' | 'fixed';
  crgc_value: number;
  crgc_mode: 'rate' | 'fixed';
  tds_value: number;
  tds_mode: 'rate' | 'fixed';
  leave_value: number;
  leave_mode: 'rate' | 'fixed';
  auditor_value: number;
  auditor_mode: 'rate' | 'fixed';
  salary_release_status: string;
  auditor_penalty_paise: number;
  leave_policy: string;
  hold_due_to_attrition_prob: string;
  attendance_bonus_paise: number;
  spot_incentive_paise: number;
  performance_pay_paise: number;
  salary_dispute_disbursement_paise: number;
  pp_quality_deduction_paise: number;
  any_advance_paise: number;
  is_valid: boolean;
  is_duplicate: boolean;
  validation_errors: { field: string; message: string }[];
  raw_data: Record<string, unknown>;
}

export interface WorkerParseResult {
  fileName: string;
  fileSize: number;
  fileHash: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  rows: ParsedStagingRow[];
}

function normalizeHeader(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  const normAliases = aliases.map(normalizeHeader);
  for (const key of Object.keys(row)) {
    if (normAliases.includes(normalizeHeader(key))) {
      const val = row[key];
      return val === null || val === undefined ? '' : String(val).trim();
    }
  }
  return '';
}

function parseDateIso(raw: string): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(raw);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const num = Number(raw);
  if (Number.isFinite(num) && num > 1000 && num < 90000) {
    const date = XLSX.SSF.parse_date_code(num);
    if (date) {
      return `${String(date.y).padStart(4, '0')}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function parseNumber(raw: string, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[₹%,\s]/g, '');
  if (cleaned === '-' || cleaned === '—' || cleaned.toLowerCase() === 'nil' || cleaned.toLowerCase() === 'na') {
    return fallback;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : NaN;
}

function parseMode(raw: string, fallback: 'rate' | 'fixed' = 'rate'): 'rate' | 'fixed' {
  const lower = raw.trim().toLowerCase();
  if (!lower) return fallback;
  if (lower === 'rs' || lower === '₹' || lower === 'inr' || lower === 'fixed' || lower === 'amount') {
    return 'fixed';
  }
  if (lower === '%' || lower === 'pct' || lower === 'percent' || lower === 'percentage' || lower === 'rate') {
    return 'rate';
  }
  return fallback;
}

function normalizeStatus(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === 'active' || lower === 'working' || lower === 'present') return 'active';
  if (lower === 'inactive' || lower === 'hold' || lower === 'absconding') return 'inactive';
  if (lower === 'on leave' || lower === 'on_leave' || lower === 'leave') return 'on_leave';
  if (lower === 'terminated' || lower === 'left' || lower === 'resigned' || lower === 'exit') return 'terminated';
  return 'active';
}

function buildEmployeeCode(fullName: string, doj: string | null, rowNumber: number): string {
  const slug =
    fullName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'EMP';
  const datePart = doj ? doj.replace(/-/g, '').slice(2, 8) : '000000';
  return `PMI-${slug}-${datePart}-${rowNumber}`;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

self.onmessage = async (event: MessageEvent<{ fileName: string; fileSize: number; buffer: ArrayBuffer }>) => {
  try {
    const { fileName, fileSize, buffer } = event.data;
    const fileHash = await computeSha256Hex(buffer);

    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('The uploaded file contains no worksheets.');
    }

    const sheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

    const seenCodes = new Set<string>();
    let validRows = 0;
    let invalidRows = 0;
    let duplicateRows = 0;

    const rows: ParsedStagingRow[] = rawRows.map((raw, idx) => {
      const rowNumber = idx + 2;
      const errors: { field: string; message: string }[] = [];

      const employeeName = pickField(raw, ['Employee name', 'Full name', 'Name']);
      const employeeIdRaw = pickField(raw, ['Employee ID', 'Employee Code', 'Emp ID']);
      const dojRaw = pickField(raw, ['Date of joining', 'Doj', 'Joining Date']);
      const teamName = pickField(raw, ['Department', 'Team Name', 'Team']);
      const statusRaw = pickField(raw, ['Status', 'Employment Status']);
      const salaryRaw = pickField(raw, ['Monthly CTC / base salary', 'Monthly CTC', 'Base Salary', 'Salary']);
      const paidDaysRaw = pickField(raw, ['Paid days', 'Paid Days']);

      // Earnings split (supports % or Rs)
      const basicRaw = pickField(raw, ['Basic salary', 'Basic']);
      const basicMode = parseMode(pickField(raw, ['Basic mode', 'Basic type']), 'rate');
      const hraRaw = pickField(raw, ['HRA']);
      const hraMode = parseMode(pickField(raw, ['HRA mode', 'HRA type']), 'rate');
      const incentiveRaw = pickField(raw, ['Incentive', 'Spot Incentive']);
      const incentiveMode = parseMode(
        pickField(raw, ['Incentive mode', 'Incentive type']),
        pickField(raw, ['Spot Incentive']) ? 'fixed' : 'rate'
      );
      const specialRaw = pickField(raw, ['Special allowance', 'Special']);
      const specialMode = parseMode(pickField(raw, ['Special mode', 'Special allowance mode']), 'rate');

      // Deductions (supports % or Rs)
      const crgcRaw = pickField(raw, ['CRGC deduction', 'CRGC']);
      const crgcMode = parseMode(pickField(raw, ['CRGC mode']), 'rate');
      const tdsRaw = pickField(raw, ['TDS']);
      const tdsMode = parseMode(pickField(raw, ['TDS mode']), 'rate');
      const leaveRaw = pickField(raw, ['Leave penalty', 'Leave']);
      const leaveMode = parseMode(pickField(raw, ['Leave mode', 'Leave penalty mode']), 'rate');
      const auditorRaw = pickField(raw, ['Auditor penalty', 'Auditor']);
      const auditorMode = parseMode(
        pickField(raw, ['Auditor mode', 'Auditor penalty mode']),
        auditorRaw && !auditorRaw.includes('%') && Number(auditorRaw) > 100 ? 'fixed' : 'rate'
      );

      // Additional Excel sheet fields (backward-compatible)
      const nameCol = pickField(raw, ['Name']);
      const salaryReleaseStatus = pickField(raw, ['Salary Release Status']);
      const leavePolicy = pickField(raw, ['Leave Policy']);
      const holdAttritionProb = pickField(raw, ['Hold Due To Attrition Prob']);
      const attendanceBonusRaw = pickField(raw, ['Attendence Bonus', 'Attendance Bonus']);
      const spotIncentiveRaw = pickField(raw, ['Spot Incentive']);
      const performancePayRaw = pickField(raw, ['Performance Pay']);
      const salaryDisputeRaw = pickField(raw, ['Salary Dispute Last Month Disbursement']);
      const ppQualityRaw = pickField(raw, ['Pp/Quality Deduction']);
      const anyAdvanceRaw = pickField(raw, ['Any Advance']);

      if (!employeeName) {
        errors.push({ field: 'Employee name', message: 'Employee name is required.' });
      }

      const doj = parseDateIso(dojRaw);
      if (dojRaw && !doj) {
        errors.push({ field: 'Date of joining', message: 'Invalid Date of joining format.' });
      }

      const salaryNum = parseNumber(salaryRaw, 0);
      if (Number.isNaN(salaryNum)) {
        errors.push({ field: 'Monthly CTC / base salary', message: 'Monthly CTC must be a valid number.' });
      }

      const paidDaysNum = paidDaysRaw ? parseNumber(paidDaysRaw, 0) : 0;
      if (Number.isNaN(paidDaysNum) || paidDaysNum > 31) {
        errors.push({ field: 'Paid days', message: 'Paid days must be between 0 and 31.' });
      }

      const basicVal = parseNumber(basicRaw, 100);
      const hraVal = parseNumber(hraRaw, 0);
      const incentiveVal = parseNumber(incentiveRaw, 0);
      const specialVal = parseNumber(specialRaw, 0);
      const crgcVal = parseNumber(crgcRaw, 5);
      const tdsVal = parseNumber(tdsRaw, 0);
      const leaveVal = parseNumber(leaveRaw, 0);
      const auditorVal = parseNumber(auditorRaw, 0);

      const employeeCode = employeeIdRaw || buildEmployeeCode(employeeName, doj, rowNumber);
      let isDuplicate = false;
      if (employeeCode) {
        const key = employeeCode.toLowerCase();
        if (seenCodes.has(key)) {
          isDuplicate = true;
          errors.push({ field: 'Employee ID', message: `Duplicate Employee ID "${employeeCode}" in file.` });
        } else {
          seenCodes.add(key);
        }
      }

      const isValid = errors.length === 0;
      if (isDuplicate) duplicateRows++;
      if (isValid) validRows++;
      else invalidRows++;

      return {
        row_number: rowNumber,
        employee_code: employeeCode,
        has_explicit_code: Boolean(employeeIdRaw),
        team_name: teamName,
        employment_status: normalizeStatus(statusRaw),
        full_name: employeeName,
        secondary_name: nameCol,
        date_of_joining: doj,
        monthly_ctc_paise: Number.isFinite(salaryNum) ? Math.round(salaryNum * 100) : 0,
        paid_days: Number.isFinite(paidDaysNum) ? paidDaysNum : 0,
        basic_value: Number.isFinite(basicVal) ? basicVal : 100,
        basic_mode: basicMode,
        hra_value: Number.isFinite(hraVal) ? hraVal : 0,
        hra_mode: hraMode,
        incentive_value: Number.isFinite(incentiveVal) ? incentiveVal : 0,
        incentive_mode: incentiveMode,
        special_value: Number.isFinite(specialVal) ? specialVal : 0,
        special_mode: specialMode,
        crgc_value: Number.isFinite(crgcVal) ? crgcVal : 5,
        crgc_mode: crgcMode,
        tds_value: Number.isFinite(tdsVal) ? tdsVal : 0,
        tds_mode: tdsMode,
        leave_value: Number.isFinite(leaveVal) ? leaveVal : 0,
        leave_mode: leaveMode,
        auditor_value: Number.isFinite(auditorVal) ? auditorVal : 0,
        auditor_mode: auditorMode,
        salary_release_status: salaryReleaseStatus,
        auditor_penalty_paise:
          auditorMode === 'fixed' && Number.isFinite(auditorVal) ? Math.round(auditorVal * 100) : 0,
        leave_policy: leavePolicy,
        hold_due_to_attrition_prob: holdAttritionProb,
        attendance_bonus_paise: Math.round((parseNumber(attendanceBonusRaw, 0) || 0) * 100),
        spot_incentive_paise: Math.round((parseNumber(spotIncentiveRaw, 0) || 0) * 100),
        performance_pay_paise: Math.round((parseNumber(performancePayRaw, 0) || 0) * 100),
        salary_dispute_disbursement_paise: Math.round((parseNumber(salaryDisputeRaw, 0) || 0) * 100),
        pp_quality_deduction_paise: Math.round((parseNumber(ppQualityRaw, 0) || 0) * 100),
        any_advance_paise: Math.round((parseNumber(anyAdvanceRaw, 0) || 0) * 100),
        is_valid: isValid,
        is_duplicate: isDuplicate,
        validation_errors: errors,
        raw_data: raw,
      };
    });

    const result: WorkerParseResult = {
      fileName,
      fileSize,
      fileHash,
      totalRows: rows.length,
      validRows,
      invalidRows,
      duplicateRows,
      rows,
    };

    self.postMessage({ type: 'success', payload: result });
  } catch (err) {
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : 'Failed to parse spreadsheet.',
    });
  }
};
