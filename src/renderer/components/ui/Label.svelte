<script lang="ts">
  import Badge from './Badge.svelte'
  let {
    label,
    tone = 'neutral',
  }: { label: string; tone?: 'neutral' | 'success' | 'danger' | 'attention' | 'accent' } = $props()
</script>

<Badge {label} {tone} />
