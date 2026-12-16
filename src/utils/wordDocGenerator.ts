import { SlipFields } from './payslipMath';
import { WORD_TEMPLATE } from './wordTemplateData';

function xmlText(value: string): string {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) {
    crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return crc >>> 0;
});

export function buildPayslipWordBlob(fields: SlipFields): Blob {
  let xml = WORD_TEMPLATE.xml.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    xmlText(fields[key as keyof SlipFields] ?? '')
  );
  // Add a single black line page border in Word OOXML section properties
  if (!xml.includes('<w:pgBorders')) {
    xml = xml.replace(
      '<w:pgSz ',
      '<w:pgBorders w:offsetFrom="page"><w:top w:val="single" w:sz="12" w:space="24" w:color="111111"/><w:left w:val="single" w:sz="12" w:space="24" w:color="111111"/><w:bottom w:val="single" w:sz="12" w:space="24" w:color="111111"/><w:right w:val="single" w:sz="12" w:space="24" w:color="111111"/></w:pgBorders><w:pgSz '
    );
  }
  const content = new TextEncoder().encode(xml);
  let crc = 0xffffffff;
  for (const byte of content) {
    crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  }
  crc = (crc ^ 0xffffffff) >>> 0;

  const archive = Uint8Array.from(atob(WORD_TEMPLATE.base), (c) => c.charCodeAt(0));
  const view = new DataView(archive.buffer);
  for (const start of [
    WORD_TEMPLATE.localHeader + 14,
    WORD_TEMPLATE.directory + WORD_TEMPLATE.documentRecord + 16,
  ]) {
    view.setUint32(start, crc, true);
    view.setUint32(start + 4, content.length, true);
    view.setUint32(start + 8, content.length, true);
  }
  view.setUint32(archive.length - 6, WORD_TEMPLATE.directory + content.length, true);

  return new Blob(
    [archive.subarray(0, WORD_TEMPLATE.directory), content, archive.subarray(WORD_TEMPLATE.directory)],
    { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
  );
}

export function downloadPayslipWord(fields: SlipFields, employeeId: string): void {
  const blob = buildPayslipWordBlob(fields);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeId = employeeId
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .slice(0, 60);
  link.href = url;
  link.download = `Salary Slip - ${safeId || 'Employee'} - ${fields.period}.docx`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

