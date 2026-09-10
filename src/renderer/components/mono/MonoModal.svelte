<script lang="ts">
  import type { Snippet } from 'svelte'
  import MonoIconButton from './MonoIconButton.svelte'
  let {
    open = $bindable(false),
    title,
    children,
    drawer = false,
    beforeClose = () => true,
  }: {
    open?: boolean
    title: string
    children: Snippet
    drawer?: boolean
    beforeClose?: () => boolean
  } = $props()
  function close() {
    if (beforeClose()) open = false
  }
  let dialog: HTMLDialogElement
  const id = $props.id()
  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  })
</script>

<dialog
  bind:this={dialog}
  class:drawer
  aria-labelledby={id}
  onclose={() => (open = false)}
  oncancel={(event) => {
    event.preventDefault()
    close()
  }}
>
  <div class="row between heading">
    <h2 {id}>{title}</h2>
    <MonoIconButton label="ปิด" onclick={close}>×</MonoIconButton>
  </div>
  {@render children()}
</dialog>

<style>
  dialog {
    border: 1px solid var(--border);
    padding: 32px;
    max-width: min(640px, 90vw);
    width: 100%;
    max-height: 90vh;
    margin: auto;
    color: var(--fg);
    background: var(--bg);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.4);
  }
  .heading {
    margin-bottom: 24px;
  }
  .drawer {
    margin: 0 0 0 auto;
    min-height: 100vh;
    max-height: 100vh;
    width: 520px;
  }
</style>
