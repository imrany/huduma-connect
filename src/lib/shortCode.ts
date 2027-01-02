const STOP_WORDS = new Set([
  'and',
  'of',
  'for',
  'the',
  'in',
  'on',
  'at',
  'by',
  'to',
  'with',
]);

const GENERIC_SECOND_WORDS = new Set([
  'department',
  'dept',
  'desk',
  'office',
  'services',
  'service',
  'centre',
  'center',
  'unit',
  'division',
  'section',
  'counter',
]);

/**
 * Derive an uppercase 2–6 character short code from a department or company name
 * (e.g. "Kenya Revenue Authority" -> "KRA", "Immigration Services" -> "IMMIG").
 */
export function deriveDepartmentShortCode(rawName: string): string {
  const words = rawName
    .trim()
    .replace(/&/g, ' and ')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);

  if (words.length === 0) return '';

  const upperWords = words.map((w) => w.toUpperCase());
  const significant = upperWords.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
  const pool = significant.length > 0 ? significant : upperWords;

  let code = '';
  if (pool.length >= 3) {
    code = pool
      .map((w) => w[0])
      .join('')
      .slice(0, 6);
  } else if (pool.length === 2) {
    const [first, second] = pool;
    if (GENERIC_SECOND_WORDS.has(second.toLowerCase())) {
      code = first.slice(0, 5);
    } else {
      code = (first.slice(0, 3) + second.slice(0, 3)).slice(0, 6);
    }
  } else {
    code = pool[0].slice(0, pool[0].length <= 6 ? 6 : 5);
  }

  code = code.replace(/[^A-Z0-9-]/g, '').slice(0, 6);
  if (code === 'GEN') {
    code = 'GEN1';
  }
  return code;
}
