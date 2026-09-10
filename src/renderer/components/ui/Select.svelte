<script lang="ts">
  import type { HTMLSelectAttributes } from 'svelte/elements'
  let {
    value = $bindable(''),
    options,
    placeholder,
    ...props
  }: Omit<HTMLSelectAttributes, 'value'> & {
    value?: string
    options: { value: string; label: string }[]
    placeholder?: string
  } = $props()
</script>

<select {...props} bind:value class={`control ${props.class ?? ''}`}>
  {#if placeholder}<option value="">{placeholder}</option>{/if}
  {#each options as option (option.value)}<option value={option.value}>{option.label}</option
    >{/each}
</select>
