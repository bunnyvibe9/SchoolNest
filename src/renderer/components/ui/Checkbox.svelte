<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements'
  let {
    checked = $bindable(false),
    label,
    ...props
  }: HTMLInputAttributes & { label: string } = $props()
</script>

<label class="row"><input {...props} type="checkbox" bind:checked /> {label}</label>

<style>
  input {
    width: 18px;
    height: 18px;
    accent-color: var(--accent-emphasis);
  }
</style>
