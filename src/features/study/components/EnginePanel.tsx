import type { Key } from '@lichess-org/chessground/types'
import type { Color } from 'chessops'
import { Cpu } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Board } from '@/components/board/Board'
import { BLACK_CHIP, WHITE_CHIP } from '@/components/evalChip'
import { moveSquares } from '@/features/training/moves'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages'
import { MOVE_KEYS, stepIndex, typing, WHEEL_STEP, type StepDirection } from '../keys'
import { formatScore, LIVE_LINES, type ShownLine } from '../liveEngine'
import type { StudyNode } from '../tree'
import type { WhiteScore } from '@/features/review/errors'

/**
 * The live engine: on or off (off, no evaluation at all), the position's evaluation and depth, then its best lines. A click
 * on a move of a line plays the line up to it; the lines hold still while the mouse is over them,
 * so that a deeper search does not move the move about to be clicked. A move under the mouse shows
 * the position it leads to on a small board, below its line. Over a line, the wheel and the arrow
 * keys go through its moves on that board (the game's board stays put), the move shown lit in the
 * line, which scrolls to it; a click on the line then plays it up to that move.
 */
export function EnginePanel({
  on,
  onToggle,
  node,
  score,
  depth,
  maxDepth,
  lines,
  failed,
  orientation,
  onPlay,
  header = true,
}: {
  on: boolean
  onToggle: (on: boolean) => void
  node: StudyNode
  /** The best line's score, the analysis's evaluation until it comes; none with the engine off */
  score: WhiteScore | undefined
  depth: number | undefined
  maxDepth: number
  lines: ShownLine[]
  failed: boolean
  /** The main board's, for the preview */
  orientation: Color
  onPlay: (moves: string[]) => void
  /** Its evaluation and switch on top; on a phone they are elsewhere (EngineHeader) */
  header?: boolean
}) {
  const [held, setHeld] = useState<{ fen: string; lines: ShownLine[] }>()
  const shown = held?.fen === node.fen ? held.lines : lines
  const [preview, setPreview] = useState<Preview>()
  const listRef = useRef<HTMLOListElement>(null)
  /** The line under the mouse, whose moves the wheel and the arrows go through */
  const overLine = useRef<number | undefined>(undefined)
  /** The mouse over the lines, and where it was at the last step by the wheel or a key */
  const pointer = useRef({ x: 0, y: 0 })
  const steppedAt = useRef<{ x: number; y: number } | undefined>(undefined)
  /** The preview as of the last step, ahead of the render: quick wheel notches each count */
  const previewRef = useRef(preview)
  useEffect(() => {
    previewRef.current = preview
  })

  /** The preview of a line's move, under its line, on the list's right: it does not move about */
  const showPreview = (line: number, at: number) => {
    const move = shown[line]?.moves[at]
    const list = listRef.current
    const button = list?.querySelector<HTMLElement>(`[data-move="${line}-${at}"]`)
    const row = button?.closest('li')
    if (!move || !list || !button || !row) return
    // A move cut off at the end of its line: the line scrolls to it, with room for what follows.
    const moves = button.closest<HTMLElement>('[data-moves]')
    if (moves) {
      const box = moves.getBoundingClientRect()
      const at = button.getBoundingClientRect()
      if (at.right > box.right - SCROLL_ROOM) moves.scrollLeft += at.right - box.right + SCROLL_ROOM
      else if (at.left < box.left) moves.scrollLeft -= box.left - at.left + SCROLL_ROOM
    }
    const frame = list.getBoundingClientRect()
    const next = {
      fen: move.fen,
      uci: move.uci,
      top: row.getBoundingClientRect().bottom - frame.top + 4,
      left: Math.max(0, frame.width - PREVIEW_SIZE),
      line,
      at,
    }
    previewRef.current = next
    setPreview(next)
  }
  const hidePreview = () => {
    previewRef.current = undefined
    setPreview(undefined)
  }
  /** One move further or back along the line under the mouse, or to its first or last move */
  const step = (direction: StepDirection): boolean => {
    const line = overLine.current
    const count = line === undefined ? 0 : (shown[line]?.moves.length ?? 0)
    if (line === undefined || count === 0) return false
    const current = previewRef.current
    const from = current?.line === line ? current.at : undefined
    showPreview(line, stepIndex(from, direction, 0, count - 1))
    steppedAt.current = pointer.current
    return true
  }
  const stepRef = useRef(step)
  useEffect(() => {
    stepRef.current = step
  })

  // The wheel over the lines goes through the moves of the line under the mouse, not the page (a
  // listener that may prevent scrolling).
  const lists = on && !failed && !node.over
  useEffect(() => {
    const element = listRef.current
    if (!element || !lists) return
    let pending = 0
    const onWheel = (event: WheelEvent) => {
      if (overLine.current === undefined) return
      event.preventDefault()
      pending += event.deltaY
      while (Math.abs(pending) >= WHEEL_STEP) {
        stepRef.current(pending > 0 ? 'forward' : 'back')
        pending -= Math.sign(pending) * WHEEL_STEP
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [lists])

  // The arrows (and Home / End) over a line go through its moves, before the page's own keys
  // (which go through the game's): a listener that comes first and stops them.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const direction = MOVE_KEYS[event.key]
      if (!direction || event.altKey || event.ctrlKey || event.metaKey || typing(event)) return
      if (!stepRef.current(direction)) return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [])

  const play = (line: ShownLine, at: number) => {
    hidePreview()
    onPlay(line.moves.slice(0, at + 1).map((item) => item.uci))
  }
  return (
    <div className="space-y-2">
      {header ? (
        <EngineHeader
          on={on}
          onToggle={onToggle}
          node={node}
          score={score}
          depth={depth}
          maxDepth={maxDepth}
        />
      ) : (
        !on && <p className="text-sm text-muted-foreground">{m.study_engine_off()}</p>
      )}
      {failed ? (
        <p className="text-sm text-loss">{m.training_engine_failed()}</p>
      ) : (
        on &&
        !node.over && (
          // The preview beside the list, not in it: a list item more would change its spacing
          // (and move the moves below).
          <div className="relative">
            <ol
              ref={listRef}
              className="space-y-1 text-sm"
              onMouseEnter={() => lines.length > 0 && setHeld({ fen: node.fen, lines })}
              onPointerMove={(event) => {
                pointer.current = { x: event.clientX, y: event.clientY }
              }}
              onMouseLeave={() => {
                setHeld(undefined)
                hidePreview()
                overLine.current = undefined
                steppedAt.current = undefined
                // The lines scrolled to a move come back to their start.
                for (const moves of listRef.current?.querySelectorAll('[data-moves]') ?? []) {
                  moves.scrollLeft = 0
                }
              }}
            >
              {Array.from({ length: LIVE_LINES }, (_, index) => {
                const line = shown[index]
                return (
                  <li
                    key={index}
                    onPointerEnter={(event) => {
                      if (event.pointerType === 'mouse') overLine.current = index
                    }}
                    // After the wheel or the arrows, a click on the line plays it up to the move
                    // shown; a click on a move plays up to that one.
                    onClick={(event) => {
                      if ((event.target as Element).closest('button')) return
                      if (line && preview?.line === index) play(line, preview.at)
                    }}
                    className="flex h-6 items-center gap-1.5 overflow-hidden rounded-sm border border-border-strong/40 bg-raised px-1.5"
                  >
                    {line ? (
                      <>
                        <span
                          className={cn(
                            'num w-11 shrink-0 rounded-sm border px-1 text-center text-xs leading-4 font-semibold',
                            scoreChip(line.score),
                          )}
                        >
                          {formatScore(line.score)}
                        </span>
                        <span
                          data-moves
                          // No ellipsis on a line scrolled to its move: it would hide the moves
                          className={cn(
                            'min-w-0 overflow-hidden text-xs whitespace-nowrap',
                            preview?.line !== index && 'text-ellipsis',
                          )}
                          title={lineText(node, line)}
                        >
                          {line.moves.map((move, at) => {
                            const label = moveLabel(node, at)
                            return (
                              <span key={at}>
                                {label && (
                                  <span className="num text-muted-foreground">{label}</span>
                                )}
                                <button
                                  type="button"
                                  data-move={`${index}-${at}`}
                                  onClick={() => play(line, at)}
                                  // A mouse only: on a touch screen, the tap plays the move.
                                  onPointerEnter={(event) => {
                                    if (event.pointerType !== 'mouse') return
                                    // A line scrolled under a still mouse: not a move it chose.
                                    const still = steppedAt.current
                                    if (
                                      still &&
                                      Math.hypot(event.clientX - still.x, event.clientY - still.y) <
                                        POINTER_SLACK
                                    ) {
                                      return
                                    }
                                    steppedAt.current = undefined
                                    showPreview(index, at)
                                  }}
                                  className={cn(
                                    'rounded-sm px-px text-text-strong',
                                    preview?.line === index &&
                                      preview.at === at &&
                                      'bg-primary text-primary-foreground',
                                  )}
                                >
                                  {move.san}
                                </button>{' '}
                              </span>
                            )
                          })}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground">…</span>
                    )}
                  </li>
                )
              })}
            </ol>
            {preview && <PreviewBoard preview={preview} orientation={orientation} />}
          </div>
        )
      )}
    </div>
  )
}

/**
 * An evaluation's chip, in the colors of the side ahead: white when White is better (or equal),
 * black when Black is; it stands out from the moves next to it.
 */
function scoreChip(score: WhiteScore): string {
  const black = 'mate' in score ? score.mate < 0 : score.cp < 0
  return black ? BLACK_CHIP : WHITE_CHIP
}

/**
 * The position's evaluation (with the engine on) and its depth, on the left; the engine's switch on
 * the right.
 */
export function EngineHeader({
  on,
  onToggle,
  node,
  score,
  depth,
  maxDepth,
}: {
  on: boolean
  onToggle: (on: boolean) => void
  node: StudyNode
  score: WhiteScore | undefined
  depth: number | undefined
  maxDepth: number
}) {
  return (
    // As tall with the engine off as on: what is below does not move when it is switched.
    <div className="flex min-h-9 items-center justify-between gap-3">
      <div className="flex min-w-0 items-baseline gap-3">
        {node.over ? (
          <span className="text-base font-medium text-text-strong">{m.study_game_over()}</span>
        ) : (
          on && (
            <span
              className={cn(
                'num rounded-md border px-2 text-2xl font-semibold',
                score ? scoreChip(score) : WHITE_CHIP,
              )}
            >
              {score ? formatScore(score) : '…'}
            </span>
          )
        )}
        {on && !node.over && depth !== undefined && (
          <span className="num text-xs text-muted-foreground">
            {m.study_depth({ depth: formatNumber(depth), max: formatNumber(maxDepth) })}
          </span>
        )}
      </div>
      <EngineSwitch on={on} onToggle={onToggle} />
    </div>
  )
}

/** "Stockfish" and its on / off switch. */
export function EngineSwitch({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      <Cpu className="size-3.5" aria-hidden />
      {m.study_engine()}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={m.study_engine_toggle()}
        onClick={() => onToggle(!on)}
        className={cn(
          'relative h-5 w-9 rounded-full border transition-colors',
          on ? 'border-primary bg-primary' : 'border-border-strong bg-field',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-3.5 rounded-full transition-[left]',
            on ? 'left-[1.1rem] bg-primary-foreground' : 'left-0.5 bg-muted-foreground',
          )}
        />
      </button>
    </div>
  )
}

/** The preview's width, in pixels */
const PREVIEW_SIZE = 200
/** Room kept after a move a line scrolls to, for the next one to show (px) */
const SCROLL_ROOM = 24
/** How far the mouse goes, after a step by the wheel or a key, before a move under it shows (px) */
const POINTER_SLACK = 8

type Preview = {
  fen: string
  uci: string
  top: number
  left: number
  /** Which line's move, and which move in it */
  line: number
  at: number
}

/** The position after a line's move, over what follows the lines; it cannot be played on. */
function PreviewBoard({ preview, orientation }: { preview: Preview; orientation: Color }) {
  const config = useMemo(
    () => ({
      fen: preview.fen,
      orientation,
      viewOnly: true,
      coordinates: false,
      lastMove: moveSquares(preview.uci) as [Key, Key],
      drawable: { enabled: false },
    }),
    [preview.fen, preview.uci, orientation],
  )
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-20 overflow-hidden rounded-sm border border-border-strong shadow-lg"
      style={{ top: preview.top, left: preview.left, width: PREVIEW_SIZE }}
    >
      <Board config={config} />
    </div>
  )
}

/** The number before a line's move: every White move, and the first one when it is Black's. */
function moveLabel(node: StudyNode, at: number): string | undefined {
  // The line starts with the side to move in `node`, at its FEN's move counter.
  const counter = Number(node.fen.split(' ')[5] ?? 1)
  if (node.turn === 'white') return at % 2 === 0 ? `${counter + at / 2}.` : undefined
  if (at === 0) return `${counter}…`
  return at % 2 === 1 ? `${counter + (at + 1) / 2}.` : undefined
}

function lineText(node: StudyNode, line: ShownLine): string {
  return line.moves
    .map((move, at) => [moveLabel(node, at), move.san].filter(Boolean).join(' '))
    .join(' ')
}
