<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { HTMLAnchorAttributes } from 'svelte/elements'
  let { children, ...props }: HTMLAnchorAttributes & { children?: Snippet } = $props()
</script>

<a {...props} class={`btn btn-invisible ${props.class ?? ''}`}>{@render children?.()}</a>

<style>
  a {
    color: var(--accent-fg);
    text-decoration: none;
  }
</style>
