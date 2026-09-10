<script lang="ts">
  import MonoIconButton from './MonoIconButton.svelte'
  let { message, onclose }: { message: string; onclose: () => void } = $props()
</script>

<div role="status" aria-live="polite">
  {#if message}<div class="toast row">
      <span>{message}</span><MonoIconButton label="ปิดข้อความ" onclick={onclose}>×</MonoIconButton>
    </div>{/if}
</div>

<style>
  .toast {
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 50;
    border: 1px solid var(--fg);
    background: var(--bg);
    padding: 12px 16px;
    max-width: 480px;
  }
</style>
