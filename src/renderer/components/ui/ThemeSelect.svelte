<script lang="ts">
  import { onMount } from 'svelte'
  let theme = $state('light')
  function apply() {
    document.documentElement.dataset.theme =
      theme === 'system'
        ? matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : theme
  }
  onMount(() => {
    try {
      const saved = localStorage.getItem('school.appearance')
      if (saved && ['light', 'dark', 'system'].includes(saved)) theme = saved
    } catch {
      /* Appearance storage may be unavailable; business data is unaffected. */
    }
    apply()
    const media = matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  })
  function change() {
    apply()
    try {
      localStorage.setItem('school.appearance', theme)
    } catch {
      /* Keep the selected appearance for this session. */
    }
  }
</script>

<select class="control" aria-label="รูปแบบสี" bind:value={theme} onchange={change}
  ><option value="light">สว่าง</option><option value="dark">มืด</option><option value="system"
    >ตามระบบ</option
  ></select
>

<style>
  select {
    width: auto;
    max-width: 120px;
  }
</style>
