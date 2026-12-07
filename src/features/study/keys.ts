/** A step through moves: one back or forward, or to the first or last one. */
export type StepDirection = 'back' | 'forward' | 'start' | 'end'

/** Keys that move through moves, as on the review page */
export const MOVE_KEYS: Record<string, StepDirection> = {
  ArrowLeft: 'back',
  ArrowRight: 'forward',
  ArrowUp: 'start',
  Home: 'start',
  ArrowDown: 'end',
  End: 'end',
}

/** Wheel distance for one move: a mouse notch (100 in Chrome), or many small trackpad steps */
export const WHEEL_STEP = 100

/**
 * The index one step from `from` between `first` and `last`; from none, forward starts at the first
 * and back at the last.
 */
export function stepIndex(
  from: number | undefined,
  direction: StepDirection,
  first: number,
  last: number,
): number {
  if (direction === 'start') return first
  if (direction === 'end') return last
  if (from === undefined) return direction === 'forward' ? first : last
  return Math.min(Math.max(from + (direction === 'forward' ? 1 : -1), first), last)
}

/** A key typed in a field, not for the moves */
export function typing(event: KeyboardEvent): boolean {
  const target = event.target
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable="true"]') !== null
  )
}
