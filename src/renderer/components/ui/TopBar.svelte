<script lang="ts">
  import schoolnestIcon from '../../assets/schoolnest.svg'
  import type { Snippet } from 'svelte'
  let {
    schoolName,
    context,
    children,
  }: { schoolName: string; context: string; children?: Snippet } = $props()
</script>

<header>
  <div class="row">
    <span class="brand"><img src={schoolnestIcon} width="28" height="28" alt="" />SchoolNest</span
    ><span class="school-name">{schoolName}</span>
  </div>
  <div class="row"><span class="muted">{context}</span>{@render children?.()}</div>
</header>

<style>
  header {
    grid-column: 1 / -1;
    background: var(--bg-subtle);
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    gap: 16px;
  }
  .brand {
    font-size: 18px;
  }
  .school-name {
    max-width: 340px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
