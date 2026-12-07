import { describe, expect, it } from 'vitest'
import { stepIndex } from './keys'

describe('stepIndex', () => {
  it('steps one move, within bounds', () => {
    expect(stepIndex(3, 'forward', 1, 5)).toBe(4)
    expect(stepIndex(3, 'back', 1, 5)).toBe(2)
    expect(stepIndex(5, 'forward', 1, 5)).toBe(5)
    expect(stepIndex(1, 'back', 1, 5)).toBe(1)
  })

  it('goes to either end', () => {
    expect(stepIndex(3, 'start', 1, 5)).toBe(1)
    expect(stepIndex(3, 'end', 1, 5)).toBe(5)
  })

  it('starts at the first move forward, at the last one back', () => {
    expect(stepIndex(undefined, 'forward', 0, 7)).toBe(0)
    expect(stepIndex(undefined, 'back', 0, 7)).toBe(7)
  })
})
