<script lang="ts">
  import type { Snippet } from 'svelte'
  import MonoModal from './MonoModal.svelte'
  let {
    open = $bindable(false),
    title,
    children,
  }: { open?: boolean; title: string; children: Snippet } = $props()
</script>

<MonoModal bind:open {title} drawer>{@render children()}</MonoModal>
