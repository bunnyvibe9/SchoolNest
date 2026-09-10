<script lang="ts">
  import Button from './Button.svelte'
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
    <Button variant="default" disabled={page <= 1} onclick={() => onchange(page - 1)}
      >ก่อนหน้า</Button
    ><Button variant="default" disabled={page >= pages} onclick={() => onchange(page + 1)}
      >ถัดไป</Button
    >
  </div>
</nav>
