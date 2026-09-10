<script lang="ts">
  import Icon from './Icon.svelte'
  import { tick } from 'svelte'
  let {
    label = 'การดำเนินการ',
    actions,
  }: {
    label?: string
    actions: { label: string; run: () => void; danger?: boolean; disabled?: boolean }[]
  } = $props()
  let open = $state(false)
  let trigger: HTMLButtonElement
  let panel = $state<HTMLDivElement>()
  let left = $state(0),
    top = $state(0)
  const id = $props.id()
  async function show() {
    open = !open
    if (open) {
      const rect = trigger.getBoundingClientRect()
      left = Math.max(8, Math.min(rect.right - 180, innerWidth - 188))
      top = Math.max(
        8,
        Math.min(rect.bottom + 4, innerHeight - Math.min(actions.length * 36 + 10, 300) - 8),
      )
      await tick()
      panel?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    }
  }
  function key(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      open = false
      trigger.focus()
    }
    const buttons = [...(panel?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'ArrowDown'
        ? (index + 1) % buttons.length
        : event.key === 'ArrowUp'
          ? (index + buttons.length - 1) % buttons.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : -1
    if (next >= 0) {
      event.preventDefault()
      buttons[next]?.focus()
    }
  }
</script>

<svelte:window
  onclick={(event) => {
    if (open && !trigger.contains(event.target as Node) && !panel?.contains(event.target as Node))
      open = false
  }}
/>
<button
  bind:this={trigger}
  class="btn btn-invisible"
  type="button"
  aria-label={label}
  aria-haspopup="menu"
  aria-expanded={open}
  aria-controls={id}
  onclick={show}><Icon name="more" /></button
>
{#if open}<div
    bind:this={panel}
    {id}
    style:left={`${left}px`}
    style:top={`${top}px`}
    role="menu"
    aria-label={label}
    tabindex="-1"
    onkeydown={key}
    onfocusout={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node)) open = false
    }}
  >
    {#each actions as action (action.label)}<button
        type="button"
        role="menuitem"
        disabled={action.disabled}
        class:danger={action.danger}
        onclick={() => {
          open = false
          trigger.focus()
          action.run()
        }}>{action.label}</button
      >{/each}
  </div>{/if}

<style>
  div {
    position: fixed;
    z-index: 60;
    min-width: 160px;
    padding: 4px;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-default);
    background: var(--bg-default);
    width: 180px;
    max-height: 300px;
    overflow: auto;
  }
  div button {
    display: block;
    width: 100%;
    text-align: left;
    border: 0;
    border-radius: var(--radius-small);
    padding: 6px 10px;
    background: transparent;
    color: var(--fg-default);
  }
  div button:hover,
  div button:focus-visible {
    background: var(--bg-muted);
  }
  div button.danger {
    color: var(--danger-fg);
  }
</style>
