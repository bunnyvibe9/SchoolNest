<script lang="ts">
  let { label }: { label: string } = $props()
</script>

<span>{label}</span>

<style>
  span {
    display: inline-block;
    padding: 2px 8px;
    border: 1px solid var(--border);
    font-size: 12px;
    background: var(--secondary);
  }
</style>
