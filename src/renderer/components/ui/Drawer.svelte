<script lang="ts">
  import type { Snippet } from 'svelte'
  import Dialog from './Dialog.svelte'
  let {
    open = $bindable(false),
    title,
    children,
  }: { open?: boolean; title: string; children: Snippet } = $props()
</script>

<Dialog bind:open {title} drawer>{@render children()}</Dialog>
