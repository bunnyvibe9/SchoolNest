<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { themeSchema, type AppearancePreference } from '../../../shared/schemas/appearance'
  import { unwrap, message } from '../../utils/result'
  let { userId }: { userId?: string } = $props()
  let theme = $state<'light' | 'dark' | 'system'>('light'),
    busy = $state(false),
    ready = $state(false),
    error = $state(''),
    alive = true
  let saved: AppearancePreference = { theme: null, updatedAt: null }
  function localTheme() {
    try {
      const parsed = themeSchema.safeParse(localStorage.getItem('school.appearance'))
      if (parsed.success) return parsed.data
    } catch {
      /* Device-only preference storage may be unavailable. */
    }
    return 'light' as const
  }
  function apply() {
    document.documentElement.dataset.theme =
      theme === 'system'
        ? matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : theme
  }
  async function load() {
    if (!userId || busy) return
    busy = true
    ready = false
    error = ''
    try {
      const result = unwrap(await window.school.appearance.get({ userId }))
      if (!alive) return
      saved = result
      theme = result.theme ?? localTheme()
      ready = true
      apply()
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  onMount(() => {
    theme = localTheme()
    apply()
    if (userId) void load()
    else ready = true
    const media = matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  })
  onDestroy(() => {
    alive = false
  })
  async function change() {
    if (busy || !ready) return
    apply()
    error = ''
    if (!userId) {
      try {
        localStorage.setItem('school.appearance', theme)
      } catch {
        error = 'จำรูปแบบสีของเครื่องไม่ได้ ใช้ได้เฉพาะครั้งนี้'
      }
      return
    }
    busy = true
    try {
      const result = unwrap(
        await window.school.appearance.save({ userId, theme, expectedUpdatedAt: saved.updatedAt }),
      )
      if (alive) saved = result
    } catch (cause) {
      if (alive) {
        theme = saved.theme ?? localTheme()
        apply()
        error = message(cause)
        ready = false
      }
    } finally {
      if (alive) busy = false
    }
  }
</script>

<select
  class="control"
  aria-label="รูปแบบสี"
  disabled={busy || !ready}
  aria-busy={busy}
  bind:value={theme}
  onchange={change}
>
  <option value="light">สว่าง</option><option value="dark">มืด</option><option value="system"
    >ตามระบบ</option
  >
</select>
{#if error}<span role="alert" title={error}>จำรูปแบบสีไม่สำเร็จ</span>
  {#if userId}<button type="button" class="btn btn-default" disabled={busy} onclick={load}
      >โหลดรูปแบบสีใหม่</button
    >{/if}
{/if}

<style>
  select {
    width: auto;
    max-width: 120px;
  }
</style>
