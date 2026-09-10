<script lang="ts">
  let {
    label,
    tone = 'neutral',
  }: { label: string; tone?: 'neutral' | 'success' | 'danger' | 'attention' | 'accent' } = $props()
</script>

<span class={tone}>{label}</span>

<style>
  span {
    --badge-color: var(--fg-muted);
    display: inline-block;
    padding: 0 7px;
    border: 1px solid color-mix(in srgb, var(--badge-color) 45%, var(--border-default));
    border-radius: 12px;
    font-size: 12px;
    font-weight: 500;
    color: var(--badge-color);
    background: color-mix(in srgb, var(--badge-color) 7%, var(--bg-default));
    white-space: nowrap;
  }
  .success {
    --badge-color: var(--success-fg);
  }
  .danger {
    --badge-color: var(--danger-fg);
  }
  .attention {
    --badge-color: var(--attention-fg);
  }
  .accent {
    --badge-color: var(--accent-fg);
  }
</style>
