<script lang="ts">
  import type { Snippet } from 'svelte'
  let { label, children }: { label: string; children: Snippet<[string]> } = $props()
  const id = $props.id()
</script>

<span class="anchor"
  >{@render children(id)}<span class="tip" role="tooltip" {id}>{label}</span></span
>

<style>
  .anchor {
    position: relative;
    display: inline-flex;
  }
  .tip {
    display: none;
    position: absolute;
    bottom: calc(100% + 4px);
    left: 0;
    z-index: 80;
    padding: 4px 8px;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-default);
    background: var(--bg-subtle);
    color: var(--fg-default);
    white-space: nowrap;
    font-size: 12px;
  }
  .anchor:hover .tip,
  .anchor:focus-within .tip {
    display: block;
  }
</style>
