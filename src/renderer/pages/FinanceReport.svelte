<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { FinanceReport } from '../../shared/schemas/billing'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import { unwrap, message } from '../utils/result'
  let { canEdit: canRead = false }: { canEdit?: boolean } = $props()
  let report = $state<FinanceReport | null>(null),
    busy = $state(false),
    error = $state(''),
    alive = true
  const labels = [
    'ยังไม่เกินกำหนด (รวมครบกำหนดวันนี้)',
    'เกินกำหนด 1–30 วัน',
    'เกินกำหนด 31–60 วัน',
    'เกินกำหนด 61–90 วัน',
    'เกินกำหนด 91–120 วัน',
    'เกินกำหนดมากกว่า 120 วัน',
  ]
  async function load() {
    if (busy) return
    busy = true
    error = ''
    report = null
    try {
      const result = unwrap(await window.school.billing.report())
      if (alive) report = result
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    alive = false
  })
</script>

<div class="page-header">
  <div>
    <h1>รายงานการเงิน</h1>
    <p class="muted">ยอดสะสมตามสถานะล่าสุด · หน่วยบาท (THB)</p>
  </div>
  <Button variant="default" disabled={!canRead} loading={busy} onclick={load}>โหลดรายงานใหม่</Button
  >
</div>
{#if error}<p role="alert" class="error">{error}</p>{/if}
{#if report}
  <p class="muted">
    คำนวณอายุลูกหนี้วันที่ {report.date} ตามเวลา Asia/Bangkok ไม่ใช่งบย้อนหลัง ณ วันที่เลือก
  </p>
  <DataTable
    caption="ยอดการเงินสะสม"
    columns={['ใบแจ้งหนี้ที่ไม่ยกเลิก', 'ยอดเรียกเก็บสุทธิ', 'รับชำระแล้ว', 'คงค้าง']}
    rows={[{ id: 'totals', ...report }]}
    >{#snippet row(r)}<td>{r.invoiceCount}</td><td class="money">{r.billed}</td><td class="money"
        >{r.paid}</td
      ><td class="money">{r.balance}</td>{/snippet}</DataTable
  >
  <h2>อายุลูกหนี้คงค้าง</h2>
  <DataTable
    caption="อายุลูกหนี้คงค้าง"
    columns={['ระยะเวลาเกินกำหนด', 'จำนวนใบแจ้งหนี้คงค้าง', 'ยอดคงค้าง']}
    rows={report.aging}
    >{#snippet row(r)}<td>{labels[Number(r.id)]}</td><td>{r.count}</td><td class="money"
        >{r.balance}</td
      >{/snippet}</DataTable
  >
  <p class="muted">
    นับเฉพาะใบแจ้งหนี้ที่ออกแล้ว หักการรับชำระที่ยังไม่ยกเลิก ไม่รวมร่างหรือใบแจ้งหนี้ที่ยกเลิก
    ยอดรับชำระเป็นยอดจัดสรรให้ใบแจ้งหนี้ ไม่ใช่รายการเดินบัญชีธนาคาร
  </p>
  <div class="row">
    <a href="#/invoices">ตรวจใบแจ้งหนี้และยอดคงค้าง</a><a href="#/payments">ตรวจการรับชำระ</a>
  </div>
{:else if busy}<p role="status">กำลังโหลดรายงาน…</p>{/if}

<style>
  .money {
    font-variant-numeric: tabular-nums;
    font-family: var(--font-mono, monospace);
  }
  h2 {
    margin-top: 24px;
    font-size: 18px;
  }
</style>
