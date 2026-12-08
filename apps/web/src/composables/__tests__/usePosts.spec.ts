import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ListPostsParams, Page, Post } from '../../types.ts'
import { usePosts } from '../usePosts.ts'

const post = (id: string): Post => ({
  id,
  title: `Post ${id}`,
  preview: null,
  url: `https://example.test/${id}`,
  publishedAt: '2026-11-21T10:00:00Z',
  image: null,
  tags: [],
  source: { id: 'devto', name: 'dev.to' },
})

const page = (ids: string[], nextCursor: string | null): Page<Post> => ({
  items: ids.map(post),
  nextCursor,
})

interface Call {
  params: ListPostsParams
  signal: AbortSignal | undefined
  resolve: (page: Page<Post>) => void
  reject: (error: unknown) => void
}

/**
 * A stand-in for api.posts.list. Every call waits until the test resolves or rejects it,
 * so a test decides what is in flight and in which order the replies arrive.
 */
function fakeList() {
  const calls: Call[] = []
  const list = (params: ListPostsParams = {}, options: { signal?: AbortSignal } = {}) =>
    new Promise<Page<Post>>((resolve, reject) => {
      calls.push({ params, signal: options.signal, resolve, reject })
    })
  return { list, calls }
}

const ids = (feed: ReturnType<typeof usePosts>) => feed.posts.value.map((p) => p.id)
const abortError = () => new DOMException('The operation was aborted.', 'AbortError')

/** A feed whose first page ('1', '2') is loaded and which has a next page ('c1'). */
async function loadedFeed(filters: ListPostsParams = {}) {
  const { list, calls } = fakeList()
  const feed = usePosts(list)
  const first = feed.reload(filters)
  calls[0]!.resolve(page(['1', '2'], 'c1'))
  await first
  return { feed, calls }
}

let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('usePosts', () => {
  describe('reload', () => {
    it('fetches the first page with the filters and no cursor, and shows it', async () => {
      const { list, calls } = fakeList()
      const feed = usePosts(list)

      const loaded = feed.reload({ tags: ['rust'], sources: ['devto'] })

      expect(calls).toHaveLength(1)
      expect(calls[0]!.params).toEqual({ tags: ['rust'], sources: ['devto'] })
      expect(calls[0]!.params).not.toHaveProperty('cursor')
      calls[0]!.resolve(page(['1', '2'], 'c1'))
      await loaded

      expect(ids(feed)).toEqual(['1', '2'])
      expect(feed.hasMore.value).toBe(true)
    })

    it('has nothing more to load when the server sends no next cursor', async () => {
      const { list, calls } = fakeList()
      const feed = usePosts(list)

      const loaded = feed.reload()
      calls[0]!.resolve(page(['1'], null))
      await loaded

      expect(feed.hasMore.value).toBe(false)
    })

    it('replaces the posts, and only once the new first page has arrived', async () => {
      const { feed, calls } = await loadedFeed({ tags: ['rust'] })

      const again = feed.reload({ tags: ['go'] })
      expect(ids(feed)).toEqual(['1', '2'])

      calls[1]!.resolve(page(['9'], null))
      await again
      expect(ids(feed)).toEqual(['9'])
    })

    it('starts over for new filters: the next page uses the new cursor and filters', async () => {
      const { feed, calls } = await loadedFeed({ tags: ['rust'] })

      const again = feed.reload({ tags: ['go'], sources: ['github'] })
      calls[1]!.resolve(page(['b1'], 'd1'))
      await again
      const more = feed.loadMore()

      expect(calls[2]!.params).toEqual({ tags: ['go'], sources: ['github'], cursor: 'd1' })
      calls[2]!.resolve(page(['b2'], null))
      await more
      expect(ids(feed)).toEqual(['b1', 'b2'])
    })

    it('aborts a request still in flight, and ignores its late reply', async () => {
      const { feed, calls } = await loadedFeed({ tags: ['rust'] })
      const more = feed.loadMore()

      const again = feed.reload({ tags: ['go'] })
      expect(calls[1]!.signal!.aborted).toBe(true)
      calls[2]!.resolve(page(['x'], null))
      await again
      calls[1]!.resolve(page(['late'], 'c9')) // the old filters' page arrives after all
      await more

      expect(ids(feed)).toEqual(['x'])
      expect(feed.hasMore.value).toBe(false)
      expect(feed.loadingMore.value).toBe(false)
    })
  })

  describe('loadMore', () => {
    it('sends the stored cursor with the same filters and appends the page', async () => {
      const { feed, calls } = await loadedFeed({ tags: ['rust'], sources: ['devto'] })

      const more = feed.loadMore()
      expect(calls[1]!.params).toEqual({ tags: ['rust'], sources: ['devto'], cursor: 'c1' })
      calls[1]!.resolve(page(['3', '4'], 'c2'))
      await more

      expect(ids(feed)).toEqual(['1', '2', '3', '4'])
      expect(feed.hasMore.value).toBe(true)

      const last = feed.loadMore()
      expect(calls[2]!.params.cursor).toBe('c2')
      calls[2]!.resolve(page(['5'], null))
      await last

      expect(ids(feed)).toEqual(['1', '2', '3', '4', '5'])
      expect(feed.hasMore.value).toBe(false)
    })

    it('does nothing when there is no next page', async () => {
      const { list, calls } = fakeList()
      const feed = usePosts(list)
      const first = feed.reload()
      calls[0]!.resolve(page(['1'], null))
      await first

      await feed.loadMore()

      expect(calls).toHaveLength(1)
    })

    it('does nothing before the first page has arrived', async () => {
      const { list, calls } = fakeList()
      const feed = usePosts(list)
      void feed.reload()

      await feed.loadMore()

      expect(calls).toHaveLength(1)
    })

    it('sends one request however often it is called while one is in flight', async () => {
      const { feed, calls } = await loadedFeed()

      const a = feed.loadMore()
      const b = feed.loadMore()
      const c = feed.loadMore()
      expect(calls).toHaveLength(2) // the first page and one more

      calls[1]!.resolve(page(['3'], null))
      await Promise.all([a, b, c])
      expect(ids(feed)).toEqual(['1', '2', '3'])
    })

    it('does not append a post that is already shown', async () => {
      const { feed, calls } = await loadedFeed()

      const more = feed.loadMore()
      calls[1]!.resolve(page(['2', '3'], null))
      await more

      expect(ids(feed)).toEqual(['1', '2', '3'])
    })
  })

  describe('loading flags', () => {
    it('is loading for the first page and loadingMore for later ones, never both', async () => {
      const { list, calls } = fakeList()
      const feed = usePosts(list)
      expect([feed.loading.value, feed.loadingMore.value]).toEqual([false, false])

      const first = feed.reload()
      expect([feed.loading.value, feed.loadingMore.value]).toEqual([true, false])
      calls[0]!.resolve(page(['1'], 'c1'))
      await first
      expect([feed.loading.value, feed.loadingMore.value]).toEqual([false, false])

      const more = feed.loadMore()
      expect([feed.loading.value, feed.loadingMore.value]).toEqual([false, true])
      calls[1]!.resolve(page(['2'], null))
      await more
      expect([feed.loading.value, feed.loadingMore.value]).toEqual([false, false])
    })
  })

  describe('errors', () => {
    it('keeps the posts, keeps the cursor and reports the error when a later page fails', async () => {
      const { feed, calls } = await loadedFeed()

      const more = feed.loadMore()
      calls[1]!.reject(new Error('boom'))
      await more

      expect(ids(feed)).toEqual(['1', '2'])
      expect(feed.error.value).toBeInstanceOf(Error)
      expect(feed.hasMore.value).toBe(true)
      expect(feed.loadingMore.value).toBe(false)
      expect(logged).toHaveBeenCalledOnce()
    })

    it('retries the same page after a failed one, and clears the error', async () => {
      const { feed, calls } = await loadedFeed()
      const failed = feed.loadMore()
      calls[1]!.reject(new Error('boom'))
      await failed

      const retried = feed.retry()
      expect(feed.error.value).toBeNull()
      expect(calls[2]!.params.cursor).toBe('c1')
      calls[2]!.resolve(page(['3'], null))
      await retried

      expect(ids(feed)).toEqual(['1', '2', '3'])
    })

    it('reports the error when the first page fails, and retry loads it again with the same filters', async () => {
      const { list, calls } = fakeList()
      const feed = usePosts(list)
      const first = feed.reload({ tags: ['rust'] })
      calls[0]!.reject(new Error('down'))
      await first

      expect(feed.error.value).toBeInstanceOf(Error)
      expect(feed.loading.value).toBe(false)
      expect(feed.posts.value).toEqual([])

      const retried = feed.retry()
      expect(calls[1]!.params).toEqual({ tags: ['rust'] })
      calls[1]!.resolve(page(['1'], null))
      await retried

      expect(feed.error.value).toBeNull()
      expect(ids(feed)).toEqual(['1'])
    })

    it('does not treat an aborted request as an error', async () => {
      const { list, calls } = fakeList()
      const feed = usePosts(list)
      const first = feed.reload({ tags: ['rust'] })
      const second = feed.reload({ tags: ['go'] })

      calls[0]!.reject(abortError())
      await first
      await flushPromises()

      expect(feed.error.value).toBeNull()
      expect(feed.loading.value).toBe(true) // still waiting for the second
      expect(logged).not.toHaveBeenCalled()

      calls[1]!.resolve(page(['1'], null))
      await second
      expect(feed.loading.value).toBe(false)
    })

    it('clears an earlier error when the filters change', async () => {
      const { feed, calls } = await loadedFeed()
      const failed = feed.loadMore()
      calls[1]!.reject(new Error('boom'))
      await failed

      const again = feed.reload({ tags: ['go'] })
      expect(feed.error.value).toBeNull()
      calls[2]!.resolve(page(['9'], null))
      await again
    })
  })
})
