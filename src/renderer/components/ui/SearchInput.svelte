<script lang="ts">
  import TextInput from './TextInput.svelte'
  let {
    value = $bindable(''),
    label = 'ค้นหา',
    placeholder = 'ค้นหา…',
  }: { value?: string; label?: string; placeholder?: string } = $props()
</script>

<TextInput type="search" aria-label={label} {placeholder} bind:value />
