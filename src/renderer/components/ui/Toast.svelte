<script lang="ts">
  import IconButton from './IconButton.svelte'
  let { message, onclose }: { message: string; onclose: () => void } = $props()
</script>

<div role="status" aria-live="polite">
  {#if message}<div class="toast row">
      <span>{message}</span><IconButton label="ปิดข้อความ" onclick={onclose}>×</IconButton>
    </div>{/if}
</div>

<style>
  .toast {
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 50;
    border: 1px solid var(--border);
    border-radius: var(--radius-default);
    background: var(--bg);
    padding: 12px 16px;
    max-width: 480px;
  }
</style>
