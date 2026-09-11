<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type {
    SavedInvoiceDraft,
    InvoiceDraftSummary,
    InvoiceDetails,
  } from '../../shared/schemas/billing'
  import InvoiceCreator from '../components/shared/InvoiceCreator.svelte'
  import InvoiceDocument from '../components/shared/InvoiceDocument.svelte'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import { allowLeave, dirty } from '../stores/navigation'
  import { unwrap, message } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<InvoiceDraftSummary[]>([]),
    selected = $state<SavedInvoiceDraft | null>(null),
    issued = $state<InvoiceDetails | null>(null),
    editing = $state(false),
    pending = $state(false),
    busy = $state(false),
    error = $state(''),
    reason = $state(''),
    search = $state(''),
    status = $state<'' | 'draft' | 'issued' | 'cancelled'>('draft'),
    page = $state(1),
    total = $state(0)
  let alive = true,
    request = 0
  const labels = { draft: 'ร่าง', issued: 'ออกเอกสารแล้ว', cancelled: 'ยกเลิกร่างแล้ว' }
  async function load(target = 1) {
    const version = ++request
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.billing.drafts({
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
      const result = unwrap(await window.school.billing.getDraft(id))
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
  async function document() {
    if (!selected?.invoiceId) return
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.billing.get(selected.invoiceId))
      if (alive) issued = result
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
      !window.confirm('ยืนยันยกเลิกร่าง? จะเก็บข้อมูลเดิมไว้และไม่สามารถออกเอกสารจากร่างนี้ได้')
    )
      return
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.billing.cancelDraft({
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
  function back() {
    if (busy || pending || !allowLeave()) return
    if (editing && !selected) status = 'draft'
    editing = false
    selected = null
    issued = null
    void load(page)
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
    <h1>{issued ? issued.number : 'ร่างใบแจ้งหนี้'}</h1>
    <p class="muted">ร่างไม่มีเลขที่และไม่คิดเป็นยอดค้างชำระ · ตรวจสอบข้อมูลล่าสุดก่อนออกเอกสาร</p>
  </div>
  {#if selected || editing || issued}<Button
      variant="default"
      disabled={busy || pending}
      onclick={back}>กลับรายการร่าง</Button
    >{:else if canEdit}<Button
      disabled={busy}
      onclick={() => {
        editing = true
        error = ''
      }}>สร้างร่าง</Button
    >{/if}
</div>
{#if editing}<InvoiceCreator
    initial={selected ?? undefined}
    bind:pending
    onissued={(value) => {
      editing = false
      issued = value
    }}
  />
{:else if issued}<div class="stack">
    <p>
      {issued.status === 'issued' ? 'ออกแล้ว' : 'ยกเลิกแล้ว'} · จัดการยอดและรับชำระในเมนูใบแจ้งหนี้
    </p>
    <InvoiceDocument snapshot={issued} />
  </div>
{:else if selected}<div class="stack">
    <h2>{labels[selected.status]}</h2>
    <p class="muted">ข้อมูลและยอดประมาณการ ณ ครั้งที่บันทึกร่าง · {selected.updatedAt} (UTC)</p>
    <InvoiceDocument snapshot={selected.snapshot} />{#if selected.invoiceId}<div>
        <Button variant="default" disabled={busy} onclick={document}>เปิดเอกสารที่ออกจากร่าง</Button
        >
      </div>{:else if selected.status === 'cancelled'}<p>
        เหตุผลยกเลิกร่าง: {selected.reason}
      </p>{:else if canEdit}<div>
        <Button disabled={busy} onclick={() => (editing = true)}>แก้ไขร่าง</Button>
      </div>
      <form class="stack" onsubmit={cancel}>
        <label
          >เหตุผลยกเลิกร่าง<input
            class="control"
            required
            maxlength="1000"
            disabled={busy}
            bind:value={reason}
          /></label
        >
        <div>
          <Button type="submit" variant="danger" disabled={busy || !reason.trim()}
            >ยกเลิกร่าง</Button
          >
        </div>
      </form>{/if}
  </div>
{:else}<form
    class="toolbar"
    onsubmit={(event) => {
      event.preventDefault()
      void load()
    }}
  >
    <input
      class="control"
      aria-label="ค้นหาร่างใบแจ้งหนี้"
      placeholder="ค้นหารหัสหรือชื่อนักเรียน"
      bind:value={search}
    /><select
      class="control"
      aria-label="สถานะร่าง"
      bind:value={status}
      disabled={busy}
      onchange={() => load()}
      ><option value="draft">ร่าง</option><option value="issued">ออกเอกสารแล้ว</option><option
        value="cancelled">ยกเลิกร่างแล้ว</option
      ><option value="">ทุกสถานะ</option></select
    ><Button type="submit" variant="default" disabled={busy}>ค้นหา</Button>
  </form>
  <DataTable
    caption="ร่างใบแจ้งหนี้"
    columns={['นักเรียน', 'วันที่ออกที่วางแผน', 'ยอดประมาณการ (บาท)', 'สถานะ', 'เปิด']}
    {rows}
    loading={busy}
    >{#snippet row(item)}<td>{item.studentCode} · {item.studentName}</td><td>{item.issueDate}</td
      ><td class="mono">{item.total}</td><td>{labels[item.status]}</td><td
        ><Button
          variant="invisible"
          disabled={busy}
          aria-label={`เปิดร่าง ${item.studentCode}`}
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
{#if error}<p role="alert" class="error">{error}</p>{/if}

<style>
  label {
    display: grid;
    gap: 6px;
  }
</style>
