<script lang="ts">
  import Icon from './Icon.svelte'
  let { items, current }: { items: { href: string; label: string }[]; current: string } = $props()
</script>

<aside>
  <nav aria-label="เมนูหลัก">
    {#each items as item (item.href)}<a
        href={`#${item.href}`}
        aria-current={current === item.href ? 'page' : undefined}
        ><Icon
          name={item.href.includes('year') ||
          item.href.includes('semester') ||
          item.href === '/timetable'
            ? 'calendar'
            : item.href.includes('employee') ||
                item.href.includes('teacher') ||
                item.href.includes('user') ||
                item.href.includes('student')
              ? 'people'
              : item.href.includes('settings') || item.href.includes('roles')
                ? 'settings'
                : 'book'}
        />{item.label}</a
      >{/each}
  </nav>
  <div class="muted mono footer">LOCAL / SQLITE</div>
</aside>

<style>
  aside {
    border-right: 1px solid var(--border);
    padding: 16px 12px;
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
    padding: 6px 10px;
    display: flex;
    align-items: center;
    gap: 8px;
    border-radius: var(--radius-default);
    color: var(--fg);
  }
  a:hover {
    background: var(--secondary);
  }
  a[aria-current='page'] {
    background: var(--bg-muted);
    color: var(--fg);
    font-weight: 600;
    position: relative;
  }
  a[aria-current='page']::before {
    content: '';
    position: absolute;
    left: -8px;
    top: 5px;
    bottom: 5px;
    width: 3px;
    background: var(--accent-emphasis);
    border-radius: var(--radius-small);
  }
  .footer {
    font-size: 11px;
    padding: 16px;
  }
</style>
