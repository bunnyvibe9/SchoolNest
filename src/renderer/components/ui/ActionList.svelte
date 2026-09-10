<script lang="ts">
  let {
    actions,
    label,
  }: { actions: { label: string; run: () => void; disabled?: boolean }[]; label: string } = $props()
</script>

<ul aria-label={label}>
  {#each actions as action (action.label)}<li>
      <button
        class="btn btn-invisible"
        type="button"
        disabled={action.disabled}
        onclick={action.run}>{action.label}</button
      >
    </li>{/each}
</ul>

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  button {
    width: 100%;
    justify-content: start;
  }
</style>
