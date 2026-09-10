<script lang="ts">
  import type { Snippet } from 'svelte'
  let {
    children,
    tone = 'accent',
  }: { children: Snippet; tone?: 'accent' | 'success' | 'danger' | 'attention' } = $props()
</script>

<div role={tone === 'danger' ? 'alert' : 'status'} class={tone}>{@render children()}</div>

<style>
  div {
    --flash: var(--accent-fg);
    border: 1px solid var(--flash);
    border-radius: var(--radius-default);
    padding: 10px 12px;
    background: color-mix(in srgb, var(--flash) 8%, var(--bg-default));
  }
  .success {
    --flash: var(--success-fg);
  }
  .danger {
    --flash: var(--danger-fg);
  }
  .attention {
    --flash: var(--attention-fg);
  }
</style>
