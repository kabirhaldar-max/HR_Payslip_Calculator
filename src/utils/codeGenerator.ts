export function findHighestNumericSuffix(codes: string[], prefix = 'PMI'): number {
  let max = 0;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escaped}[-_]?(\\d+)$`, 'i');
  const fallbackNum = /(\d+)$/;

  for (const code of codes) {
    const trimmed = String(code || '').trim();
    const m = regex.exec(trimmed) || fallbackNum.exec(trimmed);
    if (m) {
      const n = Number(m[1]);
      if (Number.isSafeInteger(n) && n > max && n < 10_000_000) {
        max = n;
      }
    }
  }
  return max;
}

export function formatEmployeeCode(num: number, prefix = 'PMI', minDigits = 3): string {
  return `${prefix}${String(num).padStart(minDigits, '0')}`;
}

export function generateUniqueDeptCode(deptName: string, existingCodes: string[]): string {
  const words = deptName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return '';

  // Take starting word (up to 4 chars, or first 3 chars of a long word), e.g. "IT TEAM" -> "IT"
  const firstWord = words[0];
  const prefix = firstWord.length <= 4 ? firstWord : firstWord.slice(0, 3);

  const existingSet = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
  let nextNum = findHighestNumericSuffix(existingCodes, prefix) + 1;

  while (existingSet.has(`${prefix}${String(nextNum).padStart(3, '0')}`)) {
    nextNum++;
  }
  return `${prefix}${String(nextNum).padStart(3, '0')}`;
}
