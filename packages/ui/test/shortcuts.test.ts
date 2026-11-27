import { describe, expect, it } from 'vitest'
import { isTypingTarget } from '../src/composites/shell/Shortcuts.js'

describe('shortcut typing target', () => {
  it('ignores inputs and editable content, but not ordinary controls', () => {
    const target = (matches: boolean, editable = false) => ({ closest: () => matches ? {} : null, isContentEditable: editable }) as unknown as EventTarget
    expect(isTypingTarget(target(true))).toBe(true)
    expect(isTypingTarget(target(false, true))).toBe(true)
    expect(isTypingTarget(target(false))).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})
