<script lang="ts">
  let {
    value = $bindable(''),
    name,
    options,
    disabled = false,
  }: {
    value?: string
    name: string
    options: { value: string; label: string }[]
    disabled?: boolean
  } = $props()
</script>

<div class="row">
  {#each options as option (option.value)}<label class="row"
      ><input
        type="radio"
        {name}
        {disabled}
        value={option.value}
        bind:group={value}
      />{option.label}</label
    >{/each}
</div>

<style>
  input {
    accent-color: var(--accent-emphasis);
  }
</style>
