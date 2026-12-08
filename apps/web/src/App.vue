<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import FeedHeader from './components/FeedHeader.vue'
import TagsBar from './components/TagsBar.vue'
import SourcesBar from './components/SourcesBar.vue'
import PostGrid from './components/post/PostGrid.vue'
import FeedFooter from './components/FeedFooter.vue'
import { api, type Source } from './api/index.ts'
import { useFollowedTags } from './composables/useFollowedTags.ts'
import { usePosts } from './composables/usePosts.ts'
import { useSelectedSources } from './composables/useSelectedSources.ts'

const tags = ref<string[]>([])
const sources = ref<Source[]>([])
const { posts, hasMore, loading, loadingMore, error, reload, loadMore, retry } = usePosts()
const { followed, saved, hasChanges: tagChanges, save: saveTags } = useFollowedTags()
const {
  selected: selectedSources,
  saved: savedSources,
  hasChanges: sourceChanges,
  save: saveSources,
  toggle: toggleSource,
} = useSelectedSources()
const hasChanges = computed(() => tagChanges.value || sourceChanges.value)
const sourceCount = computed(() => new Set(posts.value.map((p) => p.source.id)).size)

/** One Save button covers both the followed tags and the selected sources. */
function save() {
  saveTags()
  saveSources()
}

function follow(tag: string) {
  const name = tag.toLowerCase()
  if (!followed.value.includes(name)) followed.value = [...followed.value, name]
}

onMounted(async () => {
  try {
    tags.value = await api.tags.list()
  } catch (err) {
    console.error('Failed to load tags', err)
  }
})

onMounted(async () => {
  try {
    sources.value = await api.sources.list()
  } catch (err) {
    console.error('Failed to load sources', err)
  }
})

// New saved filters start the feed over from the first page.
watch(
  [saved, savedSources],
  () =>
    reload({
      tags: saved.value.length ? saved.value : undefined,
      sources: savedSources.value.length ? savedSources.value : undefined,
    }),
  { immediate: true },
)
</script>

<template>
  <div class="mx-auto max-w-346 px-4 sm:px-8">
    <FeedHeader :posts="posts.length" :sources="sourceCount" :interests="followed.length" />
    <TagsBar v-model:followed="followed" :tags="tags" :has-changes="hasChanges" @save="save" />
    <SourcesBar
      :sources="sources"
      :selected="selectedSources"
      @toggle="toggleSource"
      @clear="selectedSources = []"
    />
    <PostGrid :posts="posts" :followed="followed" @follow="follow" />
    <FeedFooter
      :has-more="hasMore"
      :loading="loading || loadingMore"
      :error="error !== null"
      :has-posts="posts.length > 0"
      @load-more="loadMore"
      @retry="retry"
    />
  </div>
</template>
