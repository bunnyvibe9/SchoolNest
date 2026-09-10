<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements'
  let { value = $bindable(''), ...props }: HTMLTextareaAttributes & { value?: string } = $props()
</script>

<textarea {...props} bind:value class={`control ${props.class ?? ''}`}></textarea>
