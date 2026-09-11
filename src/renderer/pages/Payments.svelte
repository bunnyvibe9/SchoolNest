<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { PaymentSummary, PaymentDetails } from '../../shared/schemas/payment'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import { unwrap, message } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<PaymentSummary[]>([]),
    selected = $state<PaymentDetails | null>(null),
    page = $state(1),
    total = $state(0),
    search = $state(''),
    status = $state<'' | 'posted' | 'cancelled'>(''),
    busy = $state(false),
    reason = $state(''),
    error = $state('')
  let alive = true,
    request = 0
  const methods = { cash: 'เงินสด', transfer: 'โอนเงิน', card: 'บัตร' }
  async function load(target = 1) {
    const version = ++request
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.payments.list({
          page: target,
          pageSize: 25,
          search,
          ...(status ? { status } : {}),
        }),
      )
      if (alive && version === request) {
        rows = result.items
        page = target
        total = result.total
      }
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) busy = false
    }
  }
  async function open(id: string) {
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.payments.get(id))
      if (alive) {
        selected = result
        reason = ''
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  async function cancel(event: SubmitEvent) {
    event.preventDefault()
    if (
      !selected ||
      busy ||
      !window.confirm(
        'ยืนยันยกเลิกการรับชำระทั้งหมดในรายการนี้? ยอดจัดสรรจะคืนเป็นยอดคงค้าง ไม่ใช่คำสั่งคืนเงินผ่านธนาคาร',
      )
    )
      return
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.payments.cancel({
          id: selected.id,
          expectedUpdatedAt: selected.updatedAt,
          reason,
        }),
      )
      if (alive) selected = result
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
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

<div class="page-header">
  <div>
    <h1>{selected ? selected.number : 'การรับชำระ'}</h1>
    <p class="muted">
      เริ่มรับชำระจากใบแจ้งหนี้ · การยกเลิกเก็บเลขที่และประวัติไว้ ไม่ดำเนินการคืนเงินจริง
    </p>
  </div>
  {#if selected}<Button
      variant="default"
      disabled={busy}
      onclick={() => {
        selected = null
        void load(page)
      }}>กลับรายการรับชำระ</Button
    >{/if}
</div>
{#if selected}<div class="stack">
    <h2>{selected.studentCode} · {selected.studentName}</h2>
    <p>
      วันที่ {selected.date} · {methods[selected.method]} · {selected.status === 'posted'
        ? 'บันทึกแล้ว'
        : 'ยกเลิกแล้ว'}
    </p>
    <p>ยอดรับชำระ <strong class="mono">{selected.amount}</strong> บาท</p>
    <p class="muted">เลขอ้างอิง: {selected.reference || '—'} · หมายเหตุ: {selected.note || '—'}</p>
    <DataTable
      caption="การจัดสรรเงิน"
      columns={['ใบแจ้งหนี้', 'ยอดจัดสรร (บาท)']}
      rows={selected.allocations.map((a) => ({ ...a, id: a.invoiceId }))}
      >{#snippet row(item)}<td class="mono">{item.invoiceNumber}</td><td class="mono"
          >{item.amount}</td
        >{/snippet}</DataTable
    >{#if selected.status === 'cancelled'}<p>
        เหตุผลยกเลิก: {selected.reason}
      </p>{:else if canEdit}<form class="stack" onsubmit={cancel}>
        <label
          >เหตุผลยกเลิกการรับชำระ<input
            class="control"
            required
            maxlength="1000"
            bind:value={reason}
            disabled={busy}
          /></label
        >
        <div>
          <Button type="submit" variant="danger" disabled={busy || !reason.trim()}
            >ยกเลิกการรับชำระ</Button
          >
        </div>
      </form>{/if}
  </div>
{:else}<form
    class="toolbar"
    onsubmit={(e) => {
      e.preventDefault()
      void load()
    }}
  >
    <input
      class="control"
      aria-label="ค้นหาการรับชำระ"
      placeholder="ค้นหาเลขที่ นักเรียน หรือเลขอ้างอิง"
      bind:value={search}
    /><select
      class="control"
      aria-label="สถานะการรับชำระ"
      bind:value={status}
      disabled={busy}
      onchange={() => load()}
      ><option value="">ทุกสถานะ</option><option value="posted">บันทึกแล้ว</option><option
        value="cancelled">ยกเลิกแล้ว</option
      ></select
    ><Button type="submit" variant="default" disabled={busy}>ค้นหา</Button>
  </form>
  <DataTable
    caption="การรับชำระ"
    columns={['เลขที่', 'นักเรียน', 'วันที่', 'ยอด (บาท)', 'สถานะ', 'เปิด']}
    {rows}
    >{#snippet row(item)}<td class="mono">{item.number}</td><td
        >{item.studentCode} · {item.studentName}</td
      ><td>{item.date}</td><td class="mono">{item.amount}</td><td
        >{item.status === 'posted' ? 'บันทึกแล้ว' : 'ยกเลิกแล้ว'}</td
      ><td
        ><Button
          variant="invisible"
          disabled={busy}
          aria-label={`เปิด ${item.number}`}
          onclick={() => open(item.id)}>เปิด</Button
        ></td
      >{/snippet}</DataTable
  ><Pagination
    {page}
    {total}
    pageSize={25}
    onchange={(target) => {
      if (!busy) void load(target)
    }}
  />{/if}
{#if error}<p role="alert" class="error">{error}</p>{/if}{#if busy}<p role="status">
    กำลังทำรายการ…
  </p>{/if}

<style>
  label {
    display: grid;
    gap: 6px;
  }
</style>
