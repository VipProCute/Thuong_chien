import { describe, expect, it } from 'vitest'
import { formatStepperValue, stepperHint } from '../src/primitives/Stepper.tsx'

describe('Stepper text', () => {
  it('formats numbers with vi-VN separators', () => {
    expect(formatStepperValue(1000)).toBe('1.000')
    expect(formatStepperValue(3.2)).toBe('3,2')
    expect(formatStepperValue(95)).toBe('95')
  })

  it('builds the hint with one space between number and unit', () => {
    expect(stepperHint(65, 'g')).toBe('tối đa 65 g')
    expect(stepperHint(30, 'ngày')).toBe('tối đa 30 ngày')
    expect(stepperHint(1500)).toBe('tối đa 1.500')
    expect(stepperHint(110, '%')).toBe('tối đa 110%')
  })
})
