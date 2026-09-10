<script lang="ts">
  let {
    value = $bindable(''),
    tabs,
    label,
  }: {
    value?: string
    tabs: { value: string; label: string; panelId?: string }[]
    label: string
  } = $props()
  function navigate(event: KeyboardEvent, index: number) {
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index + tabs.length - 1) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : -1
    if (next < 0) return
    event.preventDefault()
    value = tabs[next]?.value ?? value
    const element = event.currentTarget as HTMLButtonElement
    element.parentElement?.querySelectorAll('button')[next]?.focus()
  }
</script>

<div role="tablist" aria-label={label}>
  {#each tabs as tab, i (tab.value)}<button
      type="button"
      role="tab"
      id={tab.panelId ? `${tab.panelId}-tab` : undefined}
      aria-controls={tab.panelId}
      aria-selected={value === tab.value}
      tabindex={value === tab.value ? 0 : -1}
      onclick={() => (value = tab.value)}
      onkeydown={(event) => navigate(event, i)}>{tab.label}</button
    >{/each}
</div>

<style>
  div {
    display: flex;
    border-bottom: 1px solid var(--border);
    gap: 16px;
  }
  button {
    padding: 8px 4px;
    border: 0;
    background: transparent;
    color: var(--muted);
    border-bottom: 2px solid transparent;
  }
  button[aria-selected='true'] {
    color: var(--fg);
    border-color: var(--accent-emphasis);
    font-weight: 600;
  }
</style>
