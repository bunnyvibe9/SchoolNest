<script lang="ts" generics="T extends { id: string }">
  import type { Snippet } from 'svelte'
  let { items, row, label }: { items: T[]; row: Snippet<[T]>; label: string } = $props()
</script>

<ul aria-label={label}>
  {#each items as item (item.id)}<li>{@render row(item)}</li>{:else}<li class="muted">
      ไม่พบข้อมูล
    </li>{/each}
</ul>

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-default);
    overflow: hidden;
  }
  li {
    padding: 8px 12px;
  }
  li + li {
    border-top: 1px solid var(--border-muted);
  }
  li:hover {
    background: var(--bg-subtle);
  }
</style>
