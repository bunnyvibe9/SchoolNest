<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { HTMLButtonAttributes } from 'svelte/elements'
  let {
    children,
    variant = 'primary',
    loading = false,
    disabled = false,
    type = 'button',
    ...props
  }: HTMLButtonAttributes & {
    children?: Snippet
    variant?: 'default' | 'primary' | 'danger' | 'invisible'
    loading?: boolean
  } = $props()
</script>

<button
  {...props}
  {type}
  disabled={disabled || loading}
  aria-busy={loading}
  class={`btn btn-${variant} ${props.class ?? ''}`}
>
  {#if loading}<span aria-hidden="true">…</span>{/if}{@render children?.()}
</button>
