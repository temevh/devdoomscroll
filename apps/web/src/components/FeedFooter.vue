<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  /** There is a next page to load */
  hasMore: boolean
  /** A request is in flight (first page or a later one) */
  loading: boolean
  /** The last request failed */
  error: boolean
  /** The feed is showing at least one post */
  hasPosts: boolean
}>()

const emit = defineEmits<{ 'load-more': []; retry: [] }>()

const sentinel = ref<HTMLElement | null>(null)
const supported = typeof IntersectionObserver !== 'undefined'
let observer: IntersectionObserver | null = null
let visible = false

/** Never ask while a request is in flight, or after a failure (Retry is the way back). */
const canLoad = () => props.hasMore && !props.loading && !props.error

onMounted(() => {
  if (!supported || !sentinel.value) return
  observer = new IntersectionObserver(
    (entries) => {
      visible = entries[entries.length - 1]?.isIntersecting ?? visible
      if (visible && canLoad()) emit('load-more')
    },
    // Start fetching about a screen and a half before the bottom is reached.
    { rootMargin: '0px 0px 600px 0px' },
  )
  observer.observe(sentinel.value)
})

// An observer only reports when visibility *changes*. If a new page does not push the
// sentinel out of view (a tall window, a short page) nothing would ever report again, so
// look again once the page is in and laid out: observing anew gives a fresh report.
watch(
  () => props.loading,
  async (loading) => {
    if (loading || !observer || !sentinel.value) return
    await nextTick()
    observer.unobserve(sentinel.value)
    observer.observe(sentinel.value)
  },
)

onBeforeUnmount(() => observer?.disconnect())

const buttonClass =
  'h-8 cursor-pointer rounded-full border border-accent px-4 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
</script>

<template>
  <div class="flex flex-col items-center gap-3 pb-16 text-sm text-muted" aria-live="polite">
    <div v-if="supported" ref="sentinel" class="h-px w-full" aria-hidden="true" />

    <template v-if="error">
      <p>Couldn't load posts.</p>
      <button type="button" :class="buttonClass" @click="emit('retry')">Retry</button>
    </template>
    <p v-else-if="loading">Loading…</p>
    <button
      v-else-if="!supported && hasMore"
      type="button"
      :class="buttonClass"
      @click="emit('load-more')"
    >
      Load more
    </button>
    <p v-else-if="!hasMore && hasPosts">You've reached the end.</p>
  </div>
</template>
