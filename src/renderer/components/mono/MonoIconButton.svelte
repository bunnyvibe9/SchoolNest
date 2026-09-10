<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import MonoButton from './MonoButton.svelte'
  let { label, children, ...props }: HTMLButtonAttributes & { label: string; children: Snippet } =
    $props()
</script>

<MonoButton {...props} variant="ghost" aria-label={label} title={label}
  >{@render children()}</MonoButton
>
