<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { InvoiceDetails, InvoiceSummary } from '../../../shared/schemas/billing'
  import {
    paymentCreateSchema,
    type PaymentCreateInput,
    type PaymentDetails,
  } from '../../../shared/schemas/payment'
  import Button from '../ui/Button.svelte'
  import { dirty } from '../../stores/navigation'
  import { unwrap, message } from '../../utils/result'
  let {
    invoice,
    onsaved,
    pending = $bindable(false),
  }: {
    invoice: InvoiceDetails
    onsaved: (payment: PaymentDetails) => void
    pending?: boolean
  } = $props()
  let rows = $state<InvoiceSummary[]>([]),
    page = $state(1),
    total = $state(0),
    loading = $state(false),
    error = $state(''),
    chosen = $state<
      Record<
        string,
        { invoiceId: string; expectedUpdatedAt: string; amount: string; number: string }
      >
    >({}),
    amount = $state(''),
    date = $state(''),
    method = $state<PaymentCreateInput['method']>('cash'),
    reference = $state(''),
    note = $state('')
  const requestId = crypto.randomUUID()
  let alive = true,
    request = 0
  async function load(target = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.billing.list({
          page: target,
          pageSize: 25,
          search: '',
          studentId: invoice.studentId,
          outstanding: true,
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
      if (alive && version === request) loading = false
    }
  }
  function select(row: InvoiceSummary, checked: boolean) {
    if (checked)
      chosen[row.id] = {
        invoiceId: row.id,
        expectedUpdatedAt: row.updatedAt,
        amount: row.balance,
        number: row.number,
      }
    else delete chosen[row.id]
    dirty.set(true)
  }
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (pending) return
    const parsed = paymentCreateSchema.safeParse({
      requestId,
      studentId: invoice.studentId,
      date,
      method,
      reference,
      note,
      amount,
      allocations: Object.values(chosen).map(({ invoiceId, expectedUpdatedAt, amount }) => ({
        invoiceId,
        expectedUpdatedAt,
        amount,
      })),
    })
    if (!parsed.success) {
      error = 'กรุณาตรวจสอบยอด วันที่ เลขอ้างอิง และเลือกใบแจ้งหนี้ 1–100 รายการ'
      return
    }
    if (!window.confirm('ยืนยันบันทึกรับชำระ? การแก้ไขภายหลังต้องยกเลิกและบันทึกใหม่')) return
    pending = true
    dirty.set(true)
    error = ''
    try {
      const result = unwrap(await window.school.payments.create(parsed.data))
      if (alive) {
        dirty.set(false)
        onsaved(result)
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      pending = false
    }
  }
  onMount(() => {
    amount = invoice.balance
    date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    chosen[invoice.id] = {
      invoiceId: invoice.id,
      expectedUpdatedAt: invoice.updatedAt,
      amount: invoice.balance,
      number: invoice.number,
    }
    void load()
  })
  onDestroy(() => {
    alive = false
    request++
    dirty.set(false)
  })
</script>

<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
  <h2>รับชำระ: {invoice.studentCode} · {invoice.studentName}</h2>
  <p class="muted">
    จัดสรรได้เฉพาะใบแจ้งหนี้ของนักเรียนคนนี้ ยอดจัดสรรต้องเท่ากับยอดรับชำระและไม่เกินยอดคงเหลือ
  </p>
  <fieldset class="stack" disabled={pending}>
    <div class="field-grid">
      <label>วันที่รับชำระ<input class="control" type="date" required bind:value={date} /></label
      ><label
        >ช่องทางชำระ<select class="control" aria-label="ช่องทางชำระ" bind:value={method}
          ><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option
            value="card">บัตร</option
          ></select
        ></label
      >
    </div>
    <label
      >เลขอ้างอิง<input
        class="control"
        required={method !== 'cash'}
        maxlength="200"
        bind:value={reference}
      /></label
    >
    <h3>ใบแจ้งหนี้คงค้าง</h3>
    {#each rows as row (row.id)}<label class="row"
        ><input
          type="checkbox"
          checked={!!chosen[row.id]}
          onchange={(e) => select(row, e.currentTarget.checked)}
        />{row.number} · คงเหลือ {row.balance} บาท</label
      >{/each}
    {#if total > 25}<div class="row">
        <Button variant="default" disabled={loading || page === 1} onclick={() => load(page - 1)}
          >ก่อนหน้า</Button
        ><span>{page} / {Math.ceil(total / 25)}</span><Button
          variant="default"
          disabled={loading || page * 25 >= total}
          onclick={() => load(page + 1)}>ถัดไป</Button
        >
      </div>{/if}
    {#each Object.values(chosen) as allocation (allocation.invoiceId)}<label
        >จัดสรร {allocation.number}<input
          class="control"
          inputmode="decimal"
          required
          maxlength="12"
          bind:value={chosen[allocation.invoiceId]!.amount}
        /></label
      >{/each}
    <label
      >ยอดรับชำระ (บาท)<input
        class="control"
        inputmode="decimal"
        required
        maxlength="12"
        bind:value={amount}
      /></label
    ><label>หมายเหตุ<textarea class="control" maxlength="1000" bind:value={note}></textarea></label>
  </fieldset>
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  <div>
    <Button type="submit" disabled={pending || !Object.keys(chosen).length}>บันทึกรับชำระ</Button>
  </div>
  <p class="muted">หากยอดถูกเปลี่ยน ให้กลับใบแจ้งหนี้และเริ่มรับชำระใหม่</p>
</form>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  label:not(.row) {
    display: grid;
    gap: 6px;
  }
</style>
