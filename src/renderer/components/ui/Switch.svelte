<script lang="ts">
  let {
    checked = $bindable(false),
    label,
    disabled = false,
  }: { checked?: boolean; label: string; disabled?: boolean } = $props()
</script>

<label class="row"><input type="checkbox" role="switch" bind:checked {disabled} />{label}</label>

<style>
  input {
    appearance: none;
    width: 36px;
    height: 22px;
    border: 1px solid var(--muted);
    padding: 3px;
    border-radius: 12px;
    background: var(--bg);
  }
  input::before {
    content: '';
    display: block;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--muted);
  }
  input:checked::before {
    margin-left: 14px;
    background: var(--accent-emphasis);
  }
</style>
