<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import Button from './Button.svelte'
  let { children, ...props }: HTMLButtonAttributes & { children?: Snippet; loading?: boolean } =
    $props()
</script>

<Button {...props} variant="danger">{@render children?.()}</Button>
