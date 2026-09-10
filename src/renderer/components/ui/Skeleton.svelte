<script lang="ts">
  let { label = 'กำลังโหลด' }: { label?: string } = $props()
</script>

<div class="skeleton" role="status" aria-label={label}></div>
