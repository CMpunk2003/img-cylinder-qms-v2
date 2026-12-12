import { describe, it, expect } from 'vitest'
import v from './vectors.json'
import { isValidTagId, normaliseScan, makeTagId, checkDigit, tagIdProblem, addMonths, dueStatus, prefillVerdict, testStatus, verdictLevel, targetFillPressure, localToday } from '@/lib/validation'

describe('tag IDs (TypeScript)', () => {
  it('accepts valid and rejects invalid', () => {
    v.tagValid.forEach((t) => expect(isValidTagId(t), t).toBe(true))
    v.tagInvalid.forEach((t) => expect(isValidTagId(t), t).toBe(false))
  })
  it('normalises scanner output', () => v.normalise.forEach(([raw, want]) => expect(normaliseScan(raw)).toBe(want)))
  it('makeTagId round-trips', () => expect(makeTagId(123456)).toBe(`IMG-123456-${checkDigit('123456')}`))
  it('catches every single-digit typing error', () => {
    for (let n = 100000; n < 100400; n++) {
      const id = makeTagId(n), six = id.slice(4, 10)
      for (let p = 0; p < 6; p++) for (const dg of '0123456789') {
        if (dg === six[p]) continue
        const typo = `IMG-${six.slice(0, p)}${dg}${six.slice(p + 1)}-${id.slice(-1)}`
        expect(isValidTagId(typo)).toBe(false)
      }
    }
  })
  it('explains problems', () => {
    expect(tagIdProblem('11111')).toMatch(/Not a tag ID/)
    expect(tagIdProblem('IMG-415450-4')).toMatch(/check digit/)
    expect(tagIdProblem('IMG-415450-3')).toBeNull()
  })
})

describe('dates and verdicts (TypeScript)', () => {
  it('addMonths clamps like Postgres', () => v.addMonths.forEach(([d, n, want]) => expect(addMonths(d as string, n as number)).toBe(want)))
  it('dueStatus', () => v.dueStatus.forEach(([l, m, t, w, want]) => expect(dueStatus(l as any, m as any, t as string, w as number)).toBe(want)))
  it('prefill verdicts', () =>
    v.prefill.forEach(([status, next, on, warn, want]) =>
      expect(prefillVerdict({ status: status as any, nextDue: next as any, on: on as string, warnDays: warn as number })).toBe(want)))
  it('levels and test status', () => {
    expect(verdictLevel('STOP - x')).toBe('stop')
    expect(verdictLevel('CHECK - x')).toBe('check')
    expect(verdictLevel('OK - test due within 90 days')).toBe('ok')
    expect(testStatus(null, '2026-11-18', 90)).toBe('No test date')
  })
  it('target pressure at 25C for 137 bar', () => expect(targetFillPressure(137, 25)).toBeCloseTo(141.75, 1))
  it('localToday is a valid ISO date', () => expect(localToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/))
})
