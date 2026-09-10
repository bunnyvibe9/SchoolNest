<script lang="ts">
  let { items, current }: { items: { href: string; label: string }[]; current: string } = $props()
</script>

<aside>
  <nav aria-label="เมนูหลัก">
    {#each items as item (item.href)}<a
        href={`#${item.href}`}
        aria-current={current === item.href ? 'page' : undefined}>{item.label}</a
      >{/each}
  </nav>
  <div class="muted mono footer">LOCAL / SQLITE</div>
</aside>

<style>
  aside {
    border-right: 1px solid var(--border);
    padding: 24px 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 0;
    overflow: auto;
  }
  nav {
    display: grid;
    gap: 4px;
  }
  a {
    text-decoration: none;
    padding: 12px 16px;
  }
  a:hover {
    background: var(--secondary);
  }
  a[aria-current='page'] {
    background: var(--fg);
    color: var(--bg);
  }
  .footer {
    font-size: 11px;
    padding: 16px;
  }
</style>
