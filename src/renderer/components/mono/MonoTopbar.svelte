<script lang="ts">
  import type { Snippet } from 'svelte'
  let {
    schoolName,
    context,
    children,
  }: { schoolName: string; context: string; children?: Snippet } = $props()
</script>

<header>
  <div class="row">
    <span class="brand">SCHOOL/</span><span class="school-name">{schoolName}</span>
  </div>
  <div class="row"><span class="mono muted">{context}</span>{@render children?.()}</div>
</header>

<style>
  header {
    grid-column: 1 / -1;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 32px;
    gap: 32px;
  }
  .brand {
    font-size: 24px;
  }
  .school-name {
    max-width: 340px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
