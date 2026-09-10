<script lang="ts">
  import type { Snippet } from 'svelte'
  let { children, title }: { children: Snippet; title?: string } = $props()
</script>

<section class="card">
  {#if title}<h3>{title}</h3>{/if}{@render children()}
</section>

<style>
  .card {
    border: 1px solid var(--border);
    padding: 16px;
    border-radius: var(--radius-default);
  }
  h3 {
    margin-bottom: 16px;
  }
</style>
