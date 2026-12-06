import { useNavigate } from '@tanstack/react-router'
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Microscope,
  Repeat,
  Swords,
  Trash2,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { AnalysisProgress } from '@/features/games/components/AnalysisInPlace'
import type { ProfileSearch } from '@/features/player/search'
import { shallowPositions, type ReviewedGame } from '@/features/review/analyze'
import { EvalChart } from '@/features/review/components/EvalChart'
import type { WhiteScore } from '@/features/review/errors'
import type { Color } from 'chessops'
import { gameRef } from '@/features/review/gameRef'
import { clocksAt, type ReviewGame } from '@/features/review/games'
import { useAnalysisSession } from '@/features/review/sessionContext'
import { trackedReview, useTracker, type TrackedAnalysis } from '@/features/review/tracker'
import { useCachedReviews } from '@/features/review/useCachedReviews'
import { SIDE_BY_SIDE, TOP_MARGIN, useBoardSize } from '@/features/training/useBoardSize'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { detectDevice } from '@/lib/device'
import { formatClock, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages'
import { LIVE_DEPTH, shownLines } from '../liveEngine'
import { gamePly, moveNotes, startStudy, studyReducer, variationStart } from '../study'
import { gameEnd, gameNodeAt, getNode, pathTo } from '../tree'
import { useLiveAnalysis } from '../useLiveAnalysis'
import { EngineHeader, EnginePanel } from './EnginePanel'
import { GameInfo } from './GameInfo'
import { MoveList } from './MoveList'
import { TimeChart } from './TimeChart'
import { EVAL_BAR, StudyBoard } from './StudyBoard'

/** The side panel's width (w-[22rem]); with the gap before it (gap-6) and the evaluation bar */
const PANEL = 352
const BESIDE = PANEL + 24 + EVAL_BAR
/** The side panel never gets shorter than this, the moves needing room */
const MIN_PANEL_HEIGHT = 520
/** How long the board is kept at the top of the window on arrival, as the page above loads */
const ALIGN_MS = 2000
const ALIGN_EVERY_MS = 50
/** Above the board on a phone, once scrolled to it */
const PHONE_TOP_MARGIN = 8
/** The chart under the board, lower than in the results */
const CHART_HEIGHT = 120
/** Keys that move through the game */
const KEYS: Record<string, 'back' | 'forward' | 'start' | 'end'> = {
  ArrowLeft: 'back',
  ArrowRight: 'forward',
  ArrowUp: 'start',
  Home: 'start',
  ArrowDown: 'end',
  End: 'end',
}

/** The game's analysis or deepening under way (tracker.ts), whoever runs it */
type Work = TrackedAnalysis

type PhoneTab = 'moves' | 'engine' | 'chart' | 'time' | 'info'
/** The charts under the board: the evaluation's, the time's */
type ChartTab = 'eval' | 'time'

/**
 * A game to study on its own page: the board as large as the training's, the evaluation bar, the
 * live engine and its best lines, the moves with their variations, the evaluation chart. Any move
 * can be played on the board, which makes a variation. The analysis's errors are shown when the
 * game was analysed (from the cache, judged with the analysis's rules), with the training of them;
 * otherwise a button analyses it here. On a phone, the board on top and the rest in tabs.
 */
export function StudyView({
  game,
  ply,
  usernames,
  player,
  back,
}: {
  game: ReviewGame
  /** The game's position to start at */
  ply: number
  usernames: ProfileSearch
  player: string | undefined
  back: ReactNode
}) {
  const ref = gameRef(game)
  const navigate = useNavigate()
  const {
    draft,
    trainGame,
    analyzeGame,
    deepenGame,
    stopGame,
    player: playerAnalysis,
  } = useAnalysisSession()
  const criteria = draft.criteria
  const wide = useMediaQuery(SIDE_BY_SIDE)

  const [state, dispatch] = useReducer(studyReducer, undefined, () => startStudy(game, ply))
  const node = getNode(state.tree, state.current)
  const [orientation, setOrientation] = useState(game.color)
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('chart')
  const [chartTab, setChartTab] = useState<ChartTab>('eval')

  // The analysis: from the cache, or made from here. It runs in the session (playerAnalysis.ts),
  // then deepens: both go on if the page is left for the profile, and show here again on return.
  const tracked = useTracker()
  const cached = useCachedReviews(
    useMemo(() => [game], [game]),
    criteria,
    String(tracked.revision),
  )
  const review = trackedReview(tracked, ref, criteria, cached.get(ref))
  const notes = moveNotes(game, review)
  const work = tracked.active.get(ref)
  /** The two steps of the analysis, before the game is judged */
  const analysing = work !== undefined && work.review === undefined

  // The live engine: on when the page opens on the game's start, off when it opens on a given
  // position (switched on only when wanted); nothing remembered. Paused while the game's analysis
  // runs (they would share the processor); a deepening gives way to it instead.
  const [engineOn, setEngineOn] = useState(ply === 0)
  const live = useLiveAnalysis(node.over ? undefined : node.fen, engineOn && !analysing)
  const lines = useMemo(
    () => (live.analysis ? shownLines(node.fen, node.turn, live.analysis) : []),
    [live.analysis, node.fen, node.turn],
  )
  const analysisCp = node.finalCp ?? (node.inGame ? notes[node.ply]?.cp : undefined)
  // Stockfish off: no evaluation anywhere, the analysis's included (the bar and figure go too).
  const score: WhiteScore | undefined = engineOn
    ? (lines[0]?.score ?? (analysisCp !== undefined ? { cp: analysisCp } : undefined))
    : undefined

  const step = useCallback(
    (direction: 'back' | 'forward' | 'start' | 'end') => dispatch({ type: 'step', direction }),
    [dispatch],
  )
  const play = useCallback((uci: string) => dispatch({ type: 'play', uci }), [dispatch])
  const goto = useCallback((id: string) => dispatch({ type: 'goto', id }), [dispatch])

  // The engine's best move, for the space bar.
  const best = engineOn && !node.over ? lines[0]?.moves[0]?.uci : undefined
  const bestRef = useRef(best)
  useEffect(() => {
    bestRef.current = best
  })

  // Arrows (and Home / End) move through the moves, the space bar plays the engine's best move,
  // F flips the board; not while typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const direction = KEYS[event.key]
      if (direction) {
        event.preventDefault()
        step(direction)
      } else if (event.key === ' ') {
        event.preventDefault()
        // Not a click on the button that has the focus (it would be pressed on release).
        if (target?.closest('button')) target.blur()
        if (bestRef.current) play(bestRef.current)
      } else if (event.key === 'f') {
        setOrientation((color) => (color === 'white' ? 'black' : 'white'))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, play])

  // The game's move on screen goes in the address (a reload or a shared link comes back to it).
  const shownPly = gamePly(state.tree, state.current)
  useEffect(() => {
    const timer = setTimeout(
      () =>
        void navigate({
          to: '/player/review',
          search: { ...usernames, review: ref, ply: shownPly },
          replace: true,
          resetScroll: false,
        }),
      300,
    )
    return () => clearTimeout(timer)
  }, [navigate, usernames, ref, shownPly])

  // On arrival, the page goes down to the board, at the top of the window (the header and the back
  // link above). On a computer, the board and the chart under it fill the window (useBoardSize):
  // once the board has its size. On a phone, as in training.
  const phoneBoardRef = useRef<HTMLDivElement>(null)
  const layoutRef = useRef<HTMLDivElement>(null)
  const chartsRef = useRef<HTMLDivElement>(null)
  const boardSize = useBoardSize(layoutRef, BESIDE, chartsRef)
  const arrived = useRef(false)
  const stopAligning = useRef<() => void>(undefined)
  useEffect(() => {
    if (arrived.current || (wide && boardSize === undefined)) return
    arrived.current = true
    const align = () => {
      const target = wide ? layoutRef.current : phoneBoardRef.current
      const top = target?.getBoundingClientRect().top
      const margin = wide ? TOP_MARGIN : PHONE_TOP_MARGIN
      if (top !== undefined && Math.abs(top - margin) > 1) {
        window.scrollTo({ top: window.scrollY + top - margin })
      }
    }
    // What loads above meanwhile (the header's accounts, buttons) moves the board, the page may not
    // be tall enough yet, and the router may restore an older scroll: aligned again every few
    // milliseconds for a moment, unless the player scrolls first.
    align()
    const timer = setInterval(align, ALIGN_EVERY_MS)
    const end = setTimeout(() => stop(), ALIGN_MS)
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
    const stop = () => {
      clearInterval(timer)
      clearTimeout(end)
      for (const event of events) window.removeEventListener(event, stop)
    }
    for (const event of events) window.addEventListener(event, stop, { passive: true })
    stopAligning.current = stop
  }, [wide, boardSize])
  useEffect(
    () => () => {
      stopAligning.current?.()
      // Mounted again (React's strict mode does it at once): aligned again.
      arrived.current = false
    },
    [],
  )

  const variation = variationStart(state.tree, state.current)
  const mistakes = review?.mistakes.length ?? 0
  // Both clocks at the game's move on screen (a variation's: where it leaves the game, dimmed).
  const clocks = game.clock && clocksAt(game.clock, shownPly)
  const top: Color = orientation === 'white' ? 'black' : 'white'

  const board = (
    <StudyBoard
      node={node}
      orientation={orientation}
      score={score}
      evaluation={engineOn}
      arrow={engineOn ? lines[0]?.moves[0]?.uci : undefined}
      onMove={play}
      onWheelStep={step}
    />
  )
  const clock = (color: Color, edge: 'left' | 'right') =>
    clocks && (
      <ClockChip color={color} seconds={clocks[color]} dim={variation !== undefined} edge={edge} />
    )
  // The bottom player's clock on the left, the top one's on the right, the buttons between.
  const controls = (
    <div className="flex items-center gap-2">
      {clock(orientation, 'left')}
      <div
        className={cn(
          'flex min-w-0 flex-1 items-center gap-1',
          // Between the clocks, in the middle
          clocks && 'justify-center',
        )}
      >
        <ControlButton label={m.study_start()} onClick={() => step('start')}>
          <ChevronFirst />
        </ControlButton>
        <ControlButton label={m.study_back()} onClick={() => step('back')} large>
          <ChevronLeft />
        </ControlButton>
        <ControlButton label={m.study_forward()} onClick={() => step('forward')} large>
          <ChevronRight />
        </ControlButton>
        <ControlButton label={m.study_end()} onClick={() => step('end')}>
          <ChevronLast />
        </ControlButton>
        <ControlButton
          label={m.study_flip()}
          onClick={() => setOrientation((color) => (color === 'white' ? 'black' : 'white'))}
        >
          <Repeat />
        </ControlButton>
        {variation !== undefined && (
          <Button
            variant="ghost"
            size="sm"
            className={cn('text-muted-foreground', !clocks && 'ml-auto')}
            onClick={() => dispatch({ type: 'delete', id: variation })}
            title={m.study_delete_variation()}
          >
            <Trash2 data-icon="inline-start" />
            <span className={clocks ? 'sr-only' : 'max-sm:sr-only'}>
              {m.study_delete_variation_short()}
            </span>
          </Button>
        )}
      </div>
      {clock(top, 'right')}
    </div>
  )
  const action = (
    <StudyAction
      review={review}
      work={work}
      failed={playerAnalysis.failed.has(ref)}
      mistakes={mistakes}
      onTrain={() => review && trainGame(review.mistakes, criteria)}
      onAnalyse={() => analyzeGame(game)}
      onDeepen={() => review && deepenGame(review)}
      onStop={() => stopGame(ref)}
    />
  )
  const engine = (header: boolean) => (
    <EnginePanel
      header={header}
      on={engineOn}
      onToggle={setEngineOn}
      node={node}
      score={score}
      depth={live.analysis?.depth}
      maxDepth={LIVE_DEPTH[detectDevice()]}
      lines={lines}
      failed={live.failed}
      orientation={orientation}
      onPlay={(moves) => dispatch({ type: 'playLine', moves })}
    />
  )
  const moves = (className?: string) => (
    <MoveList
      tree={state.tree}
      current={state.current}
      notes={notes}
      onSelect={goto}
      className={className}
    />
  )
  // The game's own line (its variations aside), for the time chart.
  const gameLine = useMemo(() => pathTo(state.tree, gameEnd(state.tree)), [state.tree])
  const timeChart = game.clock && (
    <TimeChart
      game={game}
      positions={gameLine}
      notes={notes}
      selected={shownPly}
      onSelect={(index) => goto(gameNodeAt(state.tree, index))}
      orientation={orientation}
      height={CHART_HEIGHT}
    />
  )
  const phoneTabs: PhoneTab[] = game.clock
    ? ['chart', 'time', 'engine', 'moves', 'info']
    : ['chart', 'engine', 'moves', 'info']
  const chart = review ? (
    <EvalChart
      game={review}
      selected={shownPly}
      onSelect={(index) => goto(gameNodeAt(state.tree, index))}
      orientation={orientation}
      height={CHART_HEIGHT}
    />
  ) : (
    <p className="text-sm text-muted-foreground">{m.study_chart_unavailable()}</p>
  )

  if (!wide) {
    return (
      <div className="space-y-3">
        {back}
        <div ref={phoneBoardRef}>{board}</div>
        {controls}
        {action}
        {/* No room for the engine's panel on arrival: the evaluation and the switch at least */}
        <EngineHeader
          on={engineOn}
          onToggle={setEngineOn}
          node={node}
          score={score}
          depth={live.analysis?.depth}
          maxDepth={LIVE_DEPTH[detectDevice()]}
        />
        <div>
          <nav className="flex gap-6 border-b" aria-label={m.tabs_label()}>
            {phoneTabs.map((tab) => (
              <button
                key={tab}
                type="button"
                data-status={phoneTab === tab ? 'active' : undefined}
                onClick={() => setPhoneTab(tab)}
                className="tab-etabli pb-2.5"
              >
                {PHONE_TABS[tab]()}
              </button>
            ))}
          </nav>
          <div className="pt-3">
            {phoneTab === 'moves' && moves('max-h-80')}
            {phoneTab === 'engine' && engine(false)}
            {phoneTab === 'chart' && chart}
            {phoneTab === 'time' && timeChart}
            {phoneTab === 'info' && <GameInfo game={game} player={player} />}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {back}
      <div ref={layoutRef} className="flex items-start justify-center gap-6">
        <div className="min-w-0" style={{ width: boardSize ? boardSize + EVAL_BAR : undefined }}>
          {board}
        </div>
        <aside
          className="panel-etabli flex shrink-0 flex-col gap-3 p-3"
          // As tall as the board, and tall enough for the moves on a short window.
          style={{ width: PANEL, height: boardSize && Math.max(boardSize, MIN_PANEL_HEIGHT) }}
        >
          {engine(true)}
          {moves('-mx-1 min-h-0 flex-1 border-t pt-2')}
          <div className="border-t pt-2">{controls}</div>
          {/* The game itself, at the bottom: its players and opening, the training of its errors */}
          <div className="space-y-3 border-t pt-3">
            <GameInfo game={game} player={player} />
            {action}
          </div>
        </aside>
      </div>
      <div
        ref={chartsRef}
        className="mx-auto"
        style={{ width: boardSize ? boardSize + EVAL_BAR + 24 + PANEL : undefined }}
      >
        {timeChart ? (
          <>
            <nav className="mb-3 flex gap-6 border-b" aria-label={m.study_charts_label()}>
              {(['eval', 'time'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  data-status={chartTab === tab ? 'active' : undefined}
                  onClick={() => setChartTab(tab)}
                  className="tab-etabli pb-2"
                >
                  {tab === 'eval' ? m.study_chart_eval() : m.study_chart_time()}
                </button>
              ))}
            </nav>
            {chartTab === 'eval' ? chart : timeChart}
          </>
        ) : (
          chart
        )}
      </div>
    </div>
  )
}

const PHONE_TABS: Record<PhoneTab, () => string> = {
  moves: m.study_tab_moves,
  engine: m.study_tab_engine,
  chart: m.study_tab_chart,
  time: m.study_tab_time,
  info: m.study_tab_info,
}

/**
 * A player's clock at the move shown: what they had left, to see the time each move took. Not a
 * chip in the side's colors (those are evaluations): a neutral display, the side's color a band by
 * its outer edge (`edge`).
 */
function ClockChip({
  color,
  seconds,
  dim,
  edge,
}: {
  color: Color
  seconds: number
  dim: boolean
  edge: 'left' | 'right'
}) {
  const label = color === 'white' ? m.study_clock_white() : m.study_clock_black()
  return (
    <span
      className={cn(
        'num relative flex h-9 shrink-0 items-center rounded-md border border-border-strong bg-field text-sm text-text-strong',
        edge === 'left' ? 'pr-2 pl-3.5' : 'pr-3.5 pl-2',
        dim && 'opacity-50',
      )}
      title={label}
      aria-label={`${label} ${formatClock(seconds)}`}
    >
      {/* The side's color, a band outlined so that black shows on the dark background */}
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-1.5 w-1.5 rounded-full border border-border-strong',
          edge === 'left' ? 'left-1' : 'right-1',
          color === 'white' ? 'bg-piece-white' : 'bg-piece-black',
        )}
      />
      {formatClock(seconds)}
    </span>
  )
}

function ControlButton({
  label,
  onClick,
  large = false,
  children,
}: {
  label: string
  onClick: () => void
  large?: boolean
  children: ReactNode
}) {
  return (
    <Button
      variant="outline"
      size="icon"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(large && 'flex-1 md:flex-none')}
    >
      {children}
    </Button>
  )
}

/**
 * The page's main action: replay the game's errors once it is analysed (with "Deepen" while only
 * quick), analyse it otherwise; the progress while either computes.
 */
function StudyAction({
  review,
  work,
  failed,
  mistakes,
  onTrain,
  onAnalyse,
  onDeepen,
  onStop,
}: {
  review: ReviewedGame | undefined
  work: Work | undefined
  failed: boolean
  mistakes: number
  onTrain: () => void
  onAnalyse: () => void
  onDeepen: () => void
  onStop: () => void
}) {
  // The two steps of the analysis, waiting for its turn or under way.
  if (work && !work.review) return <AnalysisProgress analysis={work} onStop={onStop} />
  if (!review) {
    return (
      <div className="space-y-1">
        <Button onClick={onAnalyse} className="w-full" title={m.study_analyse_hint()}>
          <Microscope data-icon="inline-start" />
          {m.study_analyse()}
        </Button>
        {failed && <p className="text-xs text-loss">{m.review_failed()}</p>}
      </div>
    )
  }
  const shallow = shallowPositions(review).length
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {mistakes > 0 ? (
          <Button className="flex-1" onClick={onTrain}>
            <Swords data-icon="inline-start" />
            {m.study_train({ count: mistakes, formatted: formatNumber(mistakes) })}
          </Button>
        ) : (
          <p className="flex-1 text-sm text-win">{m.study_no_mistakes()}</p>
        )}
        {shallow > 0 && !work && (
          <Button variant="outline" onClick={onDeepen} title={m.deepen_hint()}>
            <Microscope data-icon="inline-start" />
            {m.study_deepen()}
          </Button>
        )}
      </div>
      {/* Deepening on its own after the analysis: the errors above are counted again as it goes */}
      {work && <DeepenLine work={work} onStop={onStop} />}
    </div>
  )
}

/** The game's deepening, under its action: waiting for its turn, or its progress. */
function DeepenLine({ work, onStop }: { work: Work; onStop: () => void }) {
  const background = work.by === 'background'
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-xs text-muted-foreground tabular-nums">
          {work.stage === 'deepening'
            ? m.deepen_running({ done: formatNumber(work.done), total: formatNumber(work.total) })
            : background
              ? m.deepen_background()
              : m.deepen_waiting()}
          {work.stage === 'deepening' && background && <> · {m.analysis_here_background_short()}</>}
          {work.paused && <> · {m.deepen_paused()}</>}
        </p>
        <Progress
          value={(work.done / Math.max(work.total, 1)) * 100}
          data-loading={work.stage === 'deepening' ? undefined : true}
        />
      </div>
      {!background && (
        <Button variant="ghost" size="sm" onClick={onStop} className="text-muted-foreground">
          {m.deepen_stop()}
        </Button>
      )}
    </div>
  )
}
