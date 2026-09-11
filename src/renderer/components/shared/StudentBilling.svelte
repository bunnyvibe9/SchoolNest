<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { InvoiceSummary, InvoiceDetails } from '../../../shared/schemas/billing'
  import type { PaymentSummary, PaymentDetails } from '../../../shared/schemas/payment'
  import Button from '../ui/Button.svelte'
  import DataTable from '../ui/DataTable.svelte'
  import Pagination from '../ui/Pagination.svelte'
  import InvoiceDocument from './InvoiceDocument.svelte'
  import { unwrap, message } from '../../utils/result'
  let { studentId }: { studentId: string } = $props()
  let invoices = $state<InvoiceSummary[]>([]),
    payments = $state<PaymentSummary[]>([]),
    bill = $state<InvoiceDetails | null>(null),
    payment = $state<PaymentDetails | null>(null),
    mode = $state<'invoices' | 'payments'>('invoices'),
    page = $state(1),
    total = $state(0),
    search = $state(''),
    outstanding = $state(false),
    loading = $state(false),
    error = $state('')
  let alive = true,
    request = 0
  const methods = { cash: 'เงินสด', transfer: 'โอนเงิน', card: 'บัตร' }
  async function load(target = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const query = { studentId, page: target, pageSize: 25, search }
      if (mode === 'invoices') {
        const result = unwrap(await window.school.billing.list({ ...query, outstanding }))
        if (alive && request === version) {
          invoices = result.items
          total = result.total
          page = target
        }
      } else {
        const result = unwrap(await window.school.payments.list(query))
        if (alive && request === version) {
          payments = result.items
          total = result.total
          page = target
        }
      }
    } catch (cause) {
      if (alive && request === version) error = message(cause)
    } finally {
      if (alive && request === version) loading = false
    }
  }
  async function open(id: string) {
    const version = ++request
    loading = true
    error = ''
    try {
      if (mode === 'invoices') {
        const result = unwrap(await window.school.billing.get(id))
        if (alive && request === version) bill = result
      } else {
        const result = unwrap(await window.school.payments.get(id))
        if (alive && request === version) payment = result
      }
    } catch (cause) {
      if (alive && request === version) error = message(cause)
    } finally {
      if (alive && request === version) loading = false
    }
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    alive = false
    request++
  })
</script>

<div class="stack">
  <h2>ประวัติการเงิน</h2>
  <p class="muted">
    เฉพาะนักเรียนคนนี้ · ยอดคงเหลือมาจากการรับชำระที่ยังไม่ยกเลิก · ไม่รวมร่างใบแจ้งหนี้
  </p>
  {#if bill || payment}<div>
      <Button
        variant="default"
        disabled={loading}
        onclick={() => {
          bill = null
          payment = null
        }}>กลับประวัติการเงิน</Button
      >
    </div>
    {#if bill}<h3>{bill.number} · {bill.status === 'issued' ? 'ออกแล้ว' : 'ยกเลิกแล้ว'}</h3>
      <InvoiceDocument snapshot={bill} />
      <p>รับชำระแล้ว {bill.paid} บาท · คงเหลือ {bill.balance} บาท</p>
      {#if bill.reason}<p>เหตุผลยกเลิก: {bill.reason}</p>{/if}{:else if payment}<h3>
        {payment.number} · {payment.status === 'posted' ? 'บันทึกแล้ว' : 'ยกเลิกแล้ว'}
      </h3>
      <p>{payment.date} · {methods[payment.method]} · {payment.amount} บาท</p>
      <p>เลขอ้างอิง: {payment.reference || '—'} · หมายเหตุ: {payment.note || '—'}</p>
      <DataTable
        caption="การจัดสรรเงินของนักเรียน"
        columns={['ใบแจ้งหนี้', 'ยอดจัดสรร (บาท)']}
        rows={payment.allocations.map((a) => ({ ...a, id: a.invoiceId }))}
        >{#snippet row(item)}<td>{item.invoiceNumber}</td><td class="mono">{item.amount}</td
          >{/snippet}</DataTable
      >{#if payment.reason}<p>เหตุผลยกเลิก: {payment.reason}</p>{/if}{/if}
  {:else}<form
      class="toolbar"
      onsubmit={(e) => {
        e.preventDefault()
        void load()
      }}
    >
      <select
        class="control"
        aria-label="ประเภทประวัติการเงิน"
        bind:value={mode}
        disabled={loading}
        onchange={() => {
          search = ''
          void load()
        }}
        ><option value="invoices">ใบแจ้งหนี้</option><option value="payments">การรับชำระ</option
        ></select
      ><input
        class="control"
        aria-label="ค้นหาประวัติการเงิน"
        placeholder="ค้นหาเลขที่"
        bind:value={search}
      />{#if mode === 'invoices'}<label class="row"
          ><input type="checkbox" bind:checked={outstanding} />เฉพาะคงค้าง</label
        >{/if}<Button type="submit" variant="default" disabled={loading}>ค้นหา</Button>
    </form>
    {#if mode === 'invoices'}<DataTable
        caption="ใบแจ้งหนี้ของนักเรียน"
        columns={[
          'เลขที่',
          'วันที่ออก / ครบกำหนด',
          'ยอดสุทธิ (บาท)',
          'รับชำระ (บาท)',
          'คงเหลือ (บาท)',
          'สถานะ',
          'เปิด',
        ]}
        rows={invoices}
        {loading}
        >{#snippet row(item)}<td class="mono">{item.number}</td><td
            >{item.issueDate} / {item.dueDate}</td
          ><td class="mono">{item.total}</td><td class="mono">{item.paid}</td><td class="mono"
            >{item.balance}</td
          ><td>{item.status === 'issued' ? 'ออกแล้ว' : 'ยกเลิกแล้ว'}</td><td
            ><Button
              variant="invisible"
              disabled={loading}
              aria-label={`ดู ${item.number}`}
              onclick={() => open(item.id)}>ดูเอกสาร</Button
            ></td
          >{/snippet}</DataTable
      >{:else}<DataTable
        caption="การรับชำระของนักเรียน"
        columns={['เลขที่', 'วันที่', 'ช่องทาง', 'ยอด (บาท)', 'สถานะ', 'เปิด']}
        rows={payments}
        {loading}
        >{#snippet row(item)}<td class="mono">{item.number}</td><td>{item.date}</td><td
            >{methods[item.method]}</td
          ><td class="mono">{item.amount}</td><td
            >{item.status === 'posted' ? 'บันทึกแล้ว' : 'ยกเลิกแล้ว'}</td
          ><td
            ><Button
              variant="invisible"
              disabled={loading}
              aria-label={`ดู ${item.number}`}
              onclick={() => open(item.id)}>ดูเอกสาร</Button
            ></td
          >{/snippet}</DataTable
      >{/if}<Pagination
      {page}
      {total}
      pageSize={25}
      onchange={(target) => {
        if (!loading) void load(target)
      }}
    />{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="row">
    <a href="#/invoices">ไปจัดการใบแจ้งหนี้</a><a href="#/payments">ไปจัดการการรับชำระ</a>
  </div>
</div>

<style>
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .toolbar .control {
    width: auto;
    min-width: 160px;
    flex: 1;
  }
  .toolbar select {
    flex: 0 1 180px;
  }
</style>
