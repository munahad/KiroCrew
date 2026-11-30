/**
 * What is left of the bars' cell grid after checkpoint 62: `normalize`,
 * which the sidebar's free row grid still uses, and the bars' Show setting.
 * The bars' placement is in barGroups.test.ts.
 */
import { afterEach, describe, expect, it } from 'vitest'

import { normalize, readBarStyle, setBarStyle, setItemStyle, styleInBar } from './barGrid'
import { FOCUS_ITEM } from './shellLayout'

afterEach(() => localStorage.clear())

describe('normalize', () => {
  it('keeps wanted spots, removes overlaps and keeps inside 0..n', () => {
    expect(normalize(['a', 'b'], { a: 0, b: 0 }, () => 2, 10)).toEqual({ a: 0, b: 2 })
    expect(normalize(['a', 'b'], { a: 9, b: 1 }, () => 2, 10)).toEqual({ b: 1, a: 8 })
  })
})

describe('bar Show setting', () => {
  it('starts icon only, and an item follows its bar unless it has its own choice', () => {
    expect(readBarStyle('top')).toBe('icon')
    setBarStyle('top', 'label')
    expect(styleInBar('top', FOCUS_ITEM)).toBe('label')
    setItemStyle(FOCUS_ITEM, 'icon')
    expect(styleInBar('top', FOCUS_ITEM)).toBe('icon')
  })
})
