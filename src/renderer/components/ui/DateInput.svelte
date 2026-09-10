<script lang="ts">
  import TextInput from './TextInput.svelte'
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

<TextInput type="date" {id} {required} {min} {max} aria-label={label} bind:value />
