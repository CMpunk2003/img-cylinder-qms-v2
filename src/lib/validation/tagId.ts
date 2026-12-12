/**
 * Tag ID format: IMG-NNNNNN-C
 * Six digits, then a check digit C = (10 - ((3*(d1+d3+d5) + (d2+d4+d6)) mod 10)) mod 10.
 * This catches every single-digit typing error. The same rule lives in SQL (is_valid_tag_id).
 */
export const TAG_PATTERN = /^IMG-(\d{6})-(\d)$/

export function checkDigit(six: string): number {
  if (!/^\d{6}$/.test(six)) throw new Error('Expected exactly six digits')
  const d = six.split('').map(Number)
  return (10 - ((3 * (d[0] + d[2] + d[4]) + (d[1] + d[3] + d[5])) % 10)) % 10
}

export function isValidTagId(id: string): boolean {
  const m = TAG_PATTERN.exec(id)
  return !!m && checkDigit(m[1]) === Number(m[2])
}

export function makeTagId(six: string | number): string {
  const s = String(six).padStart(6, '0')
  return `IMG-${s}-${checkDigit(s)}`
}

/** Why an ID is invalid, in words a filler can act on. Returns null when it is valid. */
export function tagIdProblem(id: string): string | null {
  if (!TAG_PATTERN.test(id)) return 'Not a tag ID. It should look like IMG-123456-7.'
  if (!isValidTagId(id)) return 'The check digit does not match. Rescan the tag or check the label.'
  return null
}

/**
 * Clean up whatever a scanner or keyboard sends: trims, removes control characters
 * (Enter/Tab suffixes), strips an AIM symbology prefix such as "]Q1", and upper-cases.
 */
export function normaliseScan(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/^\][A-Za-z][0-9A-Za-z]/, '')
    .trim()
    .toUpperCase()
}
