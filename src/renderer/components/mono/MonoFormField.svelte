<script lang="ts">
  import type { Snippet } from 'svelte'
  let {
    id,
    label,
    hint,
    error,
    required = false,
    children,
  }: {
    id: string
    label: string
    hint?: string
    error?: string
    required?: boolean
    children: Snippet
  } = $props()
</script>

<div class="field">
  <label for={id}
    >{label}{#if required}<span aria-hidden="true"> *</span>{/if}</label
  >{@render children()}{#if error}<span id={`${id}-error`} role="alert">{error}</span
    >{:else if hint}<span id={`${id}-hint`} class="muted">{hint}</span>{/if}
</div>

<style>
  .field {
    display: grid;
    gap: 8px;
  }
  label {
    font-size: 13px;
    font-weight: 600;
  }
  span {
    font-size: 12px;
  }
</style>
