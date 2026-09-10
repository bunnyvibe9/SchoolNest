<script lang="ts" generics="T extends { id: string }">
  import type { Snippet } from 'svelte'
  let {
    caption,
    columns,
    rows,
    row,
    loading = false,
  }: {
    caption: string
    columns: string[]
    rows: T[]
    row: Snippet<[T]>
    loading?: boolean
  } = $props()
</script>

<div class="table-scroll" aria-busy={loading}>
  <table>
    <caption class="sr-only">{caption}</caption><thead
      ><tr
        >{#each columns as column (column)}<th scope="col">{column}</th>{/each}</tr
      ></thead
    ><tbody>
      {#if loading}<tr><td colspan={columns.length}>กำลังโหลด…</td></tr>
      {:else if !rows.length}<tr><td colspan={columns.length}>ไม่พบข้อมูล</td></tr>
      {:else}{#each rows as item (item.id)}<tr>{@render row(item)}</tr>{/each}{/if}
    </tbody>
  </table>
</div>

<style>
  .table-scroll {
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius-default);
    max-height: 65vh;
  }
  table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    text-align: left;
    white-space: nowrap;
  }
  th {
    position: sticky;
    top: 0;
    background: var(--secondary);
    font-size: 13px;
    font-weight: 500;
    border-bottom: 1px solid var(--border);
    padding: 8px 12px;
  }
  table :global(td) {
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
  }
  tbody tr:hover {
    background: var(--secondary);
  }
</style>
