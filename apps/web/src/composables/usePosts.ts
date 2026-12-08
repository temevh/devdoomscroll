import { computed, ref } from 'vue'
import { api, type ListPostsParams, type Post } from '../api/index.ts'

/** What the feed is filtered by. Anything left out (or empty) means "all". */
export type PostFilters = Pick<ListPostsParams, 'tags' | 'sources'>

/**
 * The feed: the first page, then the pages after it one at a time (cursor pagination).
 *
 * `reload` starts over for a set of filters and replaces the posts. `loadMore` appends the
 * next page, using the cursor the server sent with the previous one; a cursor only fits the
 * filters that produced it, which is why `reload` throws it away. `list` is a parameter so
 * tests can pass a fake instead of calling the API.
 */
export function usePosts(list: typeof api.posts.list = api.posts.list) {
  const posts = ref<Post[]>([])
  const nextCursor = ref<string | null>(null)
  /** The first page is on its way. */
  const loading = ref(false)
  /** A later page is on its way. */
  const loadingMore = ref(false)
  /** Why the last request failed, or null. Aborted requests are not failures. */
  const error = ref<unknown>(null)

  const hasMore = computed(() => nextCursor.value !== null)

  let filters: PostFilters = {}
  let controller: AbortController | null = null

  async function reload(next: PostFilters = {}) {
    controller?.abort() // whatever was in flight belongs to the old filters
    controller = new AbortController()
    const { signal } = controller
    filters = next
    nextCursor.value = null
    loading.value = true
    loadingMore.value = false
    error.value = null
    try {
      const page = await list({ ...filters }, { signal })
      if (signal.aborted) return
      posts.value = page.items
      nextCursor.value = page.nextCursor
    } catch (err) {
      if (signal.aborted) return
      error.value = err
      console.error('Failed to load posts', err)
    } finally {
      // An aborted request leaves the flag to whichever request replaced it.
      if (!signal.aborted) loading.value = false
    }
  }

  async function loadMore() {
    const cursor = nextCursor.value
    if (cursor === null || loading.value || loadingMore.value) return
    controller = new AbortController()
    const { signal } = controller
    loadingMore.value = true
    error.value = null
    try {
      const page = await list({ ...filters, cursor }, { signal })
      if (signal.aborted) return
      const shown = new Set(posts.value.map((p) => p.id))
      posts.value = [...posts.value, ...page.items.filter((p) => !shown.has(p.id))]
      nextCursor.value = page.nextCursor
    } catch (err) {
      if (signal.aborted) return
      error.value = err // the cursor stays, so a retry asks for the same page
      console.error('Failed to load more posts', err)
    } finally {
      if (!signal.aborted) loadingMore.value = false
    }
  }

  /** Repeats whatever failed: the next page, or the first one if that never arrived. */
  function retry() {
    return nextCursor.value === null ? reload(filters) : loadMore()
  }

  return { posts, hasMore, loading, loadingMore, error, reload, loadMore, retry }
}
