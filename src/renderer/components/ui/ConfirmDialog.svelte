<script lang="ts">
  import Dialog from './Dialog.svelte'
  import Button from './Button.svelte'
  let {
    open = $bindable(false),
    title,
    description,
    confirmLabel = 'ยืนยัน',
    danger = false,
    onconfirm,
  }: {
    open?: boolean
    title: string
    description: string
    confirmLabel?: string
    danger?: boolean
    onconfirm: () => void | Promise<void>
  } = $props()
  let pending = $state(false)
  let error = $state('')
  async function confirm() {
    pending = true
    error = ''
    try {
      await onconfirm()
      open = false
    } catch {
      error = 'ทำรายการไม่สำเร็จ กรุณาลองใหม่'
    } finally {
      pending = false
    }
  }
</script>

<Dialog bind:open {title} beforeClose={() => !pending}
  ><div class="stack">
    <p>{description}</p>
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="dialog-actions">
      <Button variant="default" disabled={pending} onclick={() => (open = false)}>ยกเลิก</Button>
      <Button variant={danger ? 'danger' : 'primary'} loading={pending} onclick={confirm}
        >{confirmLabel}</Button
      >
    </div>
  </div></Dialog
>
