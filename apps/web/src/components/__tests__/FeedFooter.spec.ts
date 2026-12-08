import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FeedFooter from '../FeedFooter.vue'

/**
 * An IntersectionObserver that behaves like the real one where it matters: observe()
 * delivers an initial notification (a moment later, not synchronously), and it only
 * reports again when observe() is called again. Tests set `intersecting` to say whether
 * the watched element is on screen.
 */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  static intersecting = true

  options: IntersectionObserverInit | undefined
  disconnected = false
  private callback: IntersectionObserverCallback
  private watched = new Set<Element>()

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback
    this.options = options
    FakeIntersectionObserver.instances.push(this)
  }

  observe(target: Element) {
    this.watched.add(target)
    queueMicrotask(() => {
      if (!this.watched.has(target)) return
      const entry = {
        target,
        isIntersecting: FakeIntersectionObserver.intersecting,
      } as IntersectionObserverEntry
      this.callback([entry], this as unknown as IntersectionObserver)
    })
  }

  unobserve(target: Element) {
    this.watched.delete(target)
  }

  disconnect() {
    this.watched.clear()
    this.disconnected = true
  }
}

type Props = { hasMore: boolean; loading: boolean; error: boolean; hasPosts: boolean }
const idle: Props = { hasMore: true, loading: false, error: false, hasPosts: true }

async function render(props: Partial<Props> = {}) {
  const wrapper = mount(FeedFooter, { props: { ...idle, ...props } })
  await flushPromises()
  return wrapper
}

const loadMores = (wrapper: Awaited<ReturnType<typeof render>>) =>
  wrapper.emitted('load-more')?.length ?? 0

afterEach(() => {
  vi.unstubAllGlobals()
  FakeIntersectionObserver.instances = []
  FakeIntersectionObserver.intersecting = true
})

describe('FeedFooter', () => {
  describe('with IntersectionObserver', () => {
    const install = () => vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)

    it('asks for more when the bottom of the feed comes into view', async () => {
      install()

      expect(loadMores(await render())).toBe(1)
    })

    it('starts well before the bottom, so the next page is ready in time', async () => {
      install()
      await render()

      expect(FakeIntersectionObserver.instances[0]!.options?.rootMargin).toMatch(/\b600px\b/)
    })

    it('does not ask while the bottom is out of view', async () => {
      install()
      FakeIntersectionObserver.intersecting = false

      expect(loadMores(await render())).toBe(0)
    })

    it.each([
      ['a page is loading', { loading: true }],
      ['the last page failed', { error: true }],
      ['there is nothing more to load', { hasMore: false }],
    ])('does not ask while %s', async (_name, props) => {
      install()

      expect(loadMores(await render(props))).toBe(0)
    })

    it('asks again after a page has loaded and the bottom is still in view', async () => {
      install()
      const wrapper = await render({ loading: true })
      expect(loadMores(wrapper)).toBe(0)

      await wrapper.setProps({ loading: false })
      await flushPromises()
      expect(loadMores(wrapper)).toBe(1)

      // The next page arrives and still does not fill the screen.
      await wrapper.setProps({ loading: true })
      await wrapper.setProps({ loading: false })
      await flushPromises()
      expect(loadMores(wrapper)).toBe(2)
    })

    it('does not ask again once the new page has pushed the bottom out of view', async () => {
      install()
      const wrapper = await render()
      expect(loadMores(wrapper)).toBe(1)

      await wrapper.setProps({ loading: true })
      FakeIntersectionObserver.intersecting = false
      await wrapper.setProps({ loading: false })
      await flushPromises()

      expect(loadMores(wrapper)).toBe(1)
    })

    it('goes on asking after a failed page has been retried', async () => {
      install()
      const wrapper = await render({ error: true })
      expect(loadMores(wrapper)).toBe(0)

      await wrapper.setProps({ error: false, loading: true })
      await wrapper.setProps({ loading: false })
      await flushPromises()

      expect(loadMores(wrapper)).toBe(1)
    })

    it('stops watching when it is removed', async () => {
      install()
      const wrapper = await render()

      wrapper.unmount()

      expect(FakeIntersectionObserver.instances[0]!.disconnected).toBe(true)
    })

    it('has no Load more button, since scrolling does the work', async () => {
      install()
      const wrapper = await render()

      expect(wrapper.text()).not.toContain('Load more')
    })
  })

  describe('messages', () => {
    it('says it is loading while a page is on its way', async () => {
      const wrapper = await render({ loading: true })

      expect(wrapper.text()).toContain('Loading')
    })

    it('offers Retry when a page failed, and a click on it emits retry', async () => {
      const wrapper = await render({ error: true })

      expect(wrapper.text()).toContain("Couldn't load posts")
      await wrapper
        .findAll('button')
        .find((b) => b.text() === 'Retry')!
        .trigger('click')

      expect(wrapper.emitted('retry')).toHaveLength(1)
    })

    it('shows neither Retry nor the failure message when nothing failed', async () => {
      const wrapper = await render()

      expect(wrapper.text()).not.toContain('Retry')
      expect(wrapper.text()).not.toContain("Couldn't load")
    })

    it('says the end has been reached once every page is in', async () => {
      const wrapper = await render({ hasMore: false })

      expect(wrapper.text()).toContain("You've reached the end")
    })

    it('does not claim the end when there are no posts at all', async () => {
      const wrapper = await render({ hasMore: false, hasPosts: false })

      expect(wrapper.text()).not.toContain('reached the end')
    })

    it('does not claim the end while loading or after a failure', async () => {
      expect((await render({ hasMore: false, loading: true })).text()).not.toContain(
        'reached the end',
      )
      expect((await render({ hasMore: false, error: true })).text()).not.toContain(
        'reached the end',
      )
    })
  })

  describe('without IntersectionObserver', () => {
    it('offers a Load more button instead, and emits load-more only on a click', async () => {
      expect(typeof IntersectionObserver).toBe('undefined')

      const wrapper = await render()
      expect(loadMores(wrapper)).toBe(0)
      await wrapper
        .findAll('button')
        .find((b) => b.text() === 'Load more')!
        .trigger('click')

      expect(loadMores(wrapper)).toBe(1)
    })

    it('hides the button when there is nothing more, or a page is loading', async () => {
      expect((await render({ hasMore: false })).text()).not.toContain('Load more')
      expect((await render({ loading: true })).text()).not.toContain('Load more')
    })
  })
})
