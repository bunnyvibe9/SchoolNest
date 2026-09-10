<script lang="ts">
  import MonoModal from './MonoModal.svelte'
  import MonoButton from './MonoButton.svelte'
  let {
    open = $bindable(false),
    title,
    description,
    confirmLabel = 'ยืนยัน',
    onconfirm,
  }: {
    open?: boolean
    title: string
    description: string
    confirmLabel?: string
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

<MonoModal bind:open {title}
  ><div class="stack">
    <p>{description}</p>
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="row">
      <MonoButton loading={pending} onclick={confirm}>{confirmLabel}</MonoButton><MonoButton
        variant="secondary"
        disabled={pending}
        onclick={() => (open = false)}>ยกเลิก</MonoButton
      >
    </div>
  </div></MonoModal
>
