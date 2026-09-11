<script lang="ts">
  import type { InvoiceSnapshot } from '../../../shared/schemas/billing'
  import DataTable from '../ui/DataTable.svelte'
  let { snapshot }: { snapshot: InvoiceSnapshot } = $props()
</script>

<div class="stack">
  <div>
    <h2>{snapshot.schoolName}</h2>
    {#if snapshot.schoolAddress}<p class="muted">{snapshot.schoolAddress}</p>{/if}
  </div>
  <p><span class="mono">{snapshot.studentCode}</span> · {snapshot.studentName}</p>
  <p class="muted">วันที่ออก {snapshot.issueDate} · ครบกำหนด {snapshot.dueDate} · สกุลเงิน THB</p>
  <DataTable
    caption="รายการในใบแจ้งหนี้"
    columns={['รายการ', 'รายละเอียด', 'จำนวน', 'ราคาต่อหน่วย', 'จำนวนเงิน (บาท)']}
    rows={snapshot.items.map((row, index) => ({ ...row, id: String(index) }))}
    >{#snippet row(item)}<td>{item.feeCode} · {item.feeName}</td><td>{item.description || '—'}</td
      ><td class="mono">{item.quantity}</td><td class="mono">{item.unitPrice}</td><td class="mono"
        >{item.amount}</td
      >{/snippet}</DataTable
  >
  <dl class="totals">
    <dt>รวมก่อนส่วนลด</dt>
    <dd class="mono">{snapshot.subtotal}</dd>
    <dt>ส่วนลด</dt>
    <dd class="mono">{snapshot.discount}</dd>
    <dt><strong>ยอดสุทธิ (บาท)</strong></dt>
    <dd class="mono"><strong>{snapshot.total}</strong></dd>
  </dl>
  {#if snapshot.note}<p>หมายเหตุ: {snapshot.note}</p>{/if}
</div>

<style>
  .totals {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px 32px;
    max-width: 400px;
    margin: 0 0 0 auto;
  }
  .totals dd {
    margin: 0;
    text-align: right;
  }
</style>
