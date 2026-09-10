<script lang="ts">
  import MonoInput from './MonoInput.svelte'
  let {
    value = $bindable(''),
    label = 'ค้นหา',
    placeholder = 'ค้นหา…',
  }: { value?: string; label?: string; placeholder?: string } = $props()
</script>

<MonoInput type="search" aria-label={label} {placeholder} bind:value />
