<script lang="ts">
  let {
    items,
    label = 'เส้นทางหน้า',
  }: { items: { label: string; href?: string }[]; label?: string } = $props()
</script>

<nav aria-label={label}>
  <ol>
    {#each items as item, i (i)}<li>
        {#if item.href && i < items.length - 1}<a href={item.href}>{item.label}</a>{:else}<span
            aria-current="page">{item.label}</span
          >{/if}
      </li>{/each}
  </ol>
</nav>

<style>
  ol {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li + li::before {
    content: '/';
    color: var(--fg-muted);
    margin-right: 8px;
  }
</style>
