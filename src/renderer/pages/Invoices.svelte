<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { InvoiceSummary, InvoiceDetails } from '../../shared/schemas/billing'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Badge from '../components/ui/Badge.svelte'
  import PaymentCreator from '../components/shared/PaymentCreator.svelte'
  import InvoiceCreator from '../components/shared/InvoiceCreator.svelte'
  import InvoiceDocument from '../components/shared/InvoiceDocument.svelte'
  import { unwrap, message } from '../utils/result'
  import { dirty, allowLeave } from '../stores/navigation'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<InvoiceSummary[]>([]),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    status = $state<'' | 'issued' | 'cancelled'>(''),
    busy = $state(false),
    creating = $state(false),
    paying = $state(false),
    receipt = $state(''),
    outstanding = $state(false),
    pending = $state(false),
    selected = $state<InvoiceDetails | null>(null),
    error = $state(''),
    reason = $state('')
  let alive = true,
    request = 0
  async function load(target = 1) {
    const version = ++request
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.billing.list({
          page: target,
          pageSize: 25,
          search,
          outstanding,
          ...(status ? { status } : {}),
        }),
      )
      if (alive && version === request) {
        rows = result.items
        total = result.total
        page = target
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
      const result = unwrap(await window.school.billing.get(id))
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
      !reason.trim() ||
      !window.confirm('ยืนยันยกเลิกใบแจ้งหนี้? เลขที่และรายการเดิมจะยังอยู่ในประวัติ')
    )
      return
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.billing.cancel({
          id: selected.id,
          expectedUpdatedAt: selected.updatedAt,
          reason,
        }),
      )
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
  function back() {
    if (allowLeave()) {
      creating = false
      paying = false
      receipt = ''
      selected = null
      reason = ''
      void load(page)
    }
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    alive = false
    request++
    dirty.set(false)
  })
</script>

<div class="page-header">
  <div>
    <h1>{creating ? 'ออกใบแจ้งหนี้' : selected ? selected.number : 'ใบแจ้งหนี้'}</h1>
    <p class="muted">เอกสารที่ออกแล้วแก้ไขไม่ได้ · ยอดคงเหลือคำนวณจากการรับชำระที่ยังไม่ยกเลิก</p>
  </div>
  {#if creating || selected}<Button variant="default" disabled={busy || pending} onclick={back}
      >กลับรายการใบแจ้งหนี้</Button
    >{:else if canEdit}<Button
      disabled={busy}
      onclick={() => {
        error = ''
        creating = true
      }}>ออกใบแจ้งหนี้</Button
    >{/if}
</div>
{#if creating}<InvoiceCreator
    bind:pending
    onissued={(invoice) => {
      creating = false
      selected = invoice
      reason = ''
    }}
  />
{:else if paying && selected}<PaymentCreator
    invoice={selected}
    bind:pending
    onsaved={(payment) => {
      receipt = payment.number
      paying = false
      void open(selected!.id)
    }}
  />
{:else if selected}<div class="stack">
    <div>
      <Badge
        label={selected.status === 'issued' ? 'ออกแล้ว' : 'ยกเลิกแล้ว'}
        tone={selected.status === 'issued' ? 'success' : 'danger'}
      />
    </div>
    <InvoiceDocument snapshot={selected} />
    <p>รับชำระแล้ว {selected.paid} บาท · คงเหลือ {selected.balance} บาท</p>
    {#if receipt}<p role="status">บันทึกการรับชำระ {receipt}</p>{/if}
    {#if canEdit && selected.status === 'issued' && selected.balance !== '0.00'}<div>
        <Button
          disabled={busy}
          onclick={() => {
            paying = true
            receipt = ''
          }}>รับชำระใบแจ้งหนี้</Button
        >
      </div>{/if}
    {#if selected.paid !== '0.00'}<p class="muted">
        ต้องยกเลิกการรับชำระในเมนูการรับชำระก่อนยกเลิกใบแจ้งหนี้นี้
      </p>{/if}
    <p class="muted">
      สร้างเมื่อ {selected.createdAt} (UTC) · ข้อมูลนักเรียน โรงเรียน และรายการเก็บไว้ ณ เวลาออกเอกสาร
    </p>
    {#if selected.status === 'cancelled'}<p>
        เหตุผลยกเลิก: {selected.reason}
      </p>{:else if canEdit}<form class="stack" onsubmit={cancel}>
        <label
          >เหตุผลยกเลิกใบแจ้งหนี้<input
            class="control"
            required
            maxlength="1000"
            bind:value={reason}
            disabled={busy}
          /></label
        >
        <div>
          <Button
            type="submit"
            variant="danger"
            disabled={busy || !reason.trim() || selected.paid !== '0.00'}>ยกเลิกใบแจ้งหนี้</Button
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
      aria-label="ค้นหาใบแจ้งหนี้"
      placeholder="ค้นหาเลขที่ รหัสนักเรียน หรือชื่อ"
      bind:value={search}
    /><select
      class="control"
      aria-label="สถานะใบแจ้งหนี้"
      bind:value={status}
      disabled={busy}
      onchange={() => load()}
      ><option value="">ทุกสถานะ</option><option value="issued">ออกแล้ว</option><option
        value="cancelled">ยกเลิกแล้ว</option
      ></select
    ><label class="row"
      ><input
        type="checkbox"
        bind:checked={outstanding}
        disabled={busy}
        onchange={() => load()}
      />เฉพาะคงค้าง</label
    ><Button type="submit" variant="default" disabled={busy}>ค้นหา</Button>
  </form>
  <DataTable
    caption="ใบแจ้งหนี้"
    columns={[
      'เลขที่',
      'นักเรียน ณ วันที่ออก',
      'วันที่ออก / ครบกำหนด',
      'ยอดสุทธิ (บาท)',
      'คงเหลือ (บาท)',
      'สถานะ',
      'เปิด',
    ]}
    {rows}
    >{#snippet row(item)}<td class="mono">{item.number}</td><td
        >{item.studentCode} · {item.studentName}</td
      ><td>{item.issueDate} / {item.dueDate}</td><td class="mono">{item.total}</td><td class="mono"
        >{item.balance}</td
      ><td>{item.status === 'issued' ? 'ออกแล้ว' : 'ยกเลิกแล้ว'}</td><td
        ><Button
          variant="invisible"
          disabled={busy}
          aria-label={`เปิด ${item.number}`}
          onclick={() => open(item.id)}>เปิด</Button
        ></td
      >{/snippet}</DataTable
  >
  <Pagination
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
  label:not(.row) {
    display: grid;
    gap: 6px;
  }
</style>
