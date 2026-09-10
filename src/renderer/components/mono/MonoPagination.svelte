<script lang="ts">
  import MonoButton from './MonoButton.svelte'
  let {
    page,
    pageSize,
    total,
    onchange,
  }: { page: number; pageSize: number; total: number; onchange: (page: number) => void } = $props()
  const pages = $derived(Math.max(1, Math.ceil(total / pageSize)))
</script>

<nav class="row between" aria-label="แบ่งหน้าข้อมูล">
  <span class="muted">{total.toLocaleString('th-TH')} รายการ · หน้า {page} / {pages}</span>
  <div class="row">
    <MonoButton variant="secondary" disabled={page <= 1} onclick={() => onchange(page - 1)}
      >ก่อนหน้า</MonoButton
    ><MonoButton variant="secondary" disabled={page >= pages} onclick={() => onchange(page + 1)}
      >ถัดไป</MonoButton
    >
  </div>
</nav>
