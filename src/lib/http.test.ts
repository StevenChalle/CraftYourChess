import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, fetchOk, shouldRetry } from './http'

describe('fetchOk', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('throws an ApiError with the status of a failed answer', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }))
    const error = await fetchOk('lichess', 'https://lichess.org/x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).isRateLimited).toBe(true)
  })

  it('throws an ApiError without status when nothing answers (a 429 the browser hides)', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch')
    })
    const error = (await fetchOk('lichess', 'https://lichess.org/x').catch(
      (e: unknown) => e,
    )) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.isUnreachable).toBe(true)
    expect(error.mayBeRateLimited).toBe(true)
  })

  it('lets an abort through as it is', async () => {
    const abort = new DOMException('Aborted', 'AbortError')
    vi.stubGlobal('fetch', async () => {
      throw abort
    })
    await expect(fetchOk('lichess', 'https://lichess.org/x')).rejects.toBe(abort)
  })
})

describe('ApiError', () => {
  it('takes only Lichess unreachable for its limit', () => {
    expect(new ApiError('lichess', 0, '').mayBeRateLimited).toBe(true)
    expect(new ApiError('chesscom', 0, '').mayBeRateLimited).toBe(false)
    expect(new ApiError('chesscom', 429, '').mayBeRateLimited).toBe(true)
    expect(new ApiError('lichess', 500, '').mayBeRateLimited).toBe(false)
  })
})

describe('shouldRetry', () => {
  it('never retries a missing account or a limit, retries anything else twice', () => {
    expect(shouldRetry(0, new ApiError('lichess', 404, ''))).toBe(false)
    expect(shouldRetry(0, new ApiError('lichess', 0, ''))).toBe(false)
    expect(shouldRetry(0, new ApiError('chesscom', 0, ''))).toBe(true)
    expect(shouldRetry(2, new ApiError('chesscom', 500, ''))).toBe(false)
  })
})
