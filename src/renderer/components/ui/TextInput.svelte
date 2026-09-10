<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements'
  let { value = $bindable(''), ...props }: Omit<HTMLInputAttributes, 'value'> & { value?: string } =
    $props()
</script>

<input {...props} bind:value class={`control ${props.class ?? ''}`} />
