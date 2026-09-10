<script lang="ts">
  import MonoInput from './MonoInput.svelte'
  let {
    value = $bindable(''),
    id,
    required = false,
    min,
    max,
    label,
  }: {
    value?: string
    id?: string
    required?: boolean
    min?: string
    max?: string
    label?: string
  } = $props()
</script>

<MonoInput type="date" {id} {required} {min} {max} aria-label={label} bind:value />
