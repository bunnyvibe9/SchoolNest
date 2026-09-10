<script lang="ts">
  let { name }: { name: string } = $props()
</script>

<span role="img" aria-label={name}>{Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?'}</span>

<style>
  span {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--bg-muted);
    border: 1px solid var(--border-default);
    font-size: 12px;
    font-weight: 600;
  }
</style>
