<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import {
    invoiceDraftSchema,
    invoiceIssueSchema,
    type SavedInvoiceDraft,
    type InvoiceDraftInput,
    type InvoiceDetails,
    type InvoicePreview,
    type FeeItem,
  } from '../../../shared/schemas/billing'
  import Button from '../ui/Button.svelte'
  import InvoiceDocument from './InvoiceDocument.svelte'
  import { dirty } from '../../stores/navigation'
  import { unwrap, message } from '../../utils/result'
  let {
    onissued,
    initial,
    pending = $bindable(false),
  }: {
    onissued: (invoice: InvoiceDetails) => void
    initial?: SavedInvoiceDraft
    pending?: boolean
  } = $props()
  let draft = $state<InvoiceDraftInput>({
      requestId: crypto.randomUUID(),
      studentId: '',
      issueDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date()),
      dueDate: '',
      note: '',
      discount: '0.00',
      items: [],
    }),
    saved = $state<SavedInvoiceDraft | null>(null),
    savedNotice = $state(''),
    preview = $state<InvoicePreview | null>(null),
    error = $state(''),
    studentRows = $state<{ id: string; label: string }[]>([]),
    studentSelected = $state<{ id: string; label: string } | null>(null),
    studentSearch = $state(''),
    studentPage = $state(1),
    studentTotal = $state(0),
    studentLoading = $state(false),
    fees = $state<FeeItem[]>([]),
    feeId = $state(''),
    feeSearch = $state(''),
    feePage = $state(1),
    feeTotal = $state(0),
    feeLoading = $state(false),
    names = $state<Record<string, string>>({})
  let alive = true,
    studentRequest = 0,
    feeRequest = 0
  async function loadStudents(page = 1) {
    const version = ++studentRequest
    studentLoading = true
    try {
      const result = unwrap(
        await window.school.billing.students({ page, pageSize: 25, search: studentSearch }),
      )
      if (alive && version === studentRequest) {
        studentRows = result.items
        studentTotal = result.total
        studentPage = page
      }
    } catch (cause) {
      if (alive && version === studentRequest) error = message(cause)
    } finally {
      if (alive && version === studentRequest) studentLoading = false
    }
  }
  async function loadFees(page = 1) {
    const version = ++feeRequest
    feeLoading = true
    try {
      const result = unwrap(
        await window.school.billing.fees({ page, pageSize: 25, search: feeSearch, active: true }),
      )
      if (alive && version === feeRequest) {
        fees = result.items
        feeTotal = result.total
        feePage = page
        feeId = ''
      }
    } catch (cause) {
      if (alive && version === feeRequest) error = message(cause)
    } finally {
      if (alive && version === feeRequest) feeLoading = false
    }
  }
  function add() {
    const fee = fees.find((row) => row.id === feeId)
    if (!fee || draft.items.length >= 100) return
    savedNotice = ''
    names[fee.id] = `${fee.code} · ${fee.name}`
    draft.items.push({
      feeTypeId: fee.id,
      quantity: '1.000',
      unitPrice: fee.defaultAmount,
      description: '',
    })
    dirty.set(true)
  }
  async function persist(data: InvoiceDraftInput) {
    const result = unwrap(
      await window.school.billing.saveDraft({
        data,
        ...(saved ? { expectedUpdatedAt: saved.updatedAt } : {}),
      }),
    )
    if (alive) {
      saved = result
      savedNotice = 'บันทึกร่างแล้ว · เปิดต่อได้จากเมนูร่างใบแจ้งหนี้'
      dirty.set(false)
    }
  }
  async function saveDraft() {
    if (pending) return
    const parsed = invoiceDraftSchema.safeParse(draft)
    if (!parsed.success) {
      error = 'กรุณาเลือกนักเรียน เพิ่มรายการ และตรวจสอบวันที่ จำนวน และราคา'
      return
    }
    pending = true
    error = ''
    try {
      await persist(parsed.data)
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      pending = false
    }
  }
  async function review(event: SubmitEvent) {
    event.preventDefault()
    if (pending) return
    const parsed = invoiceDraftSchema.safeParse(draft)
    if (!parsed.success) {
      error = 'กรุณาเลือกนักเรียน เพิ่มรายการ และตรวจสอบวันที่ จำนวน และราคา'
      return
    }
    pending = true
    error = ''
    try {
      if (saved) await persist(parsed.data)
      const result = unwrap(await window.school.billing.preview(parsed.data))
      if (alive) preview = result
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      pending = false
    }
  }
  async function issue() {
    if (
      !preview ||
      pending ||
      !window.confirm('ยืนยันออกใบแจ้งหนี้? เอกสารจะได้รับเลขที่และไม่สามารถแก้ไขได้')
    )
      return
    pending = true
    error = ''
    try {
      const result = unwrap(
        await window.school.billing.issue(
          invoiceIssueSchema.parse({
            ...draft,
            fingerprint: preview.fingerprint,
            expectedDraftUpdatedAt: saved?.updatedAt,
          }),
        ),
      )
      if (alive) {
        dirty.set(false)
        onissued(result)
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      pending = false
    }
  }
  onMount(() => {
    if (initial) {
      saved = initial
      draft = invoiceDraftSchema.parse(initial.data)
      studentSelected = {
        id: initial.data.studentId,
        label: `${initial.snapshot.studentCode} · ${initial.snapshot.studentName}`,
      }
      names = Object.fromEntries(
        initial.snapshot.items.map((row) => [row.feeTypeId, `${row.feeCode} · ${row.feeName}`]),
      )
    } else draft.dueDate = draft.issueDate
    void loadStudents()
    void loadFees()
  })
  onDestroy(() => {
    alive = false
    studentRequest++
    feeRequest++
    dirty.set(false)
  })
</script>

{#if preview}
  <div class="stack">
    <p class="muted">ตรวจสอบข้อมูลและยอดเงินก่อนออกเอกสาร · ยังไม่มีเลขที่ใบแจ้งหนี้</p>
    <InvoiceDocument snapshot={preview.snapshot} />
    <div class="row">
      <Button disabled={pending} onclick={issue}>ยืนยันออกใบแจ้งหนี้</Button><Button
        variant="default"
        disabled={pending}
        onclick={() => {
          preview = null
          error = ''
        }}>กลับแก้ไขรายการ</Button
      >
    </div>
  </div>
{:else}
  <form
    class="stack"
    onsubmit={review}
    oninput={() => {
      dirty.set(true)
      savedNotice = ''
    }}
  >
    <fieldset class="stack" disabled={pending}>
      <div class="stack">
        <label for="invoice-student">นักเรียน (รวมประวัติที่ปิดใช้งาน)</label>
        <div class="row">
          <input
            class="control"
            aria-label="ค้นหานักเรียนสำหรับใบแจ้งหนี้"
            placeholder="ค้นหารหัสหรือชื่อ"
            bind:value={studentSearch}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void loadStudents()
              }
            }}
          /><Button variant="default" disabled={studentLoading} onclick={() => loadStudents()}
            >ค้นหานักเรียน</Button
          >
        </div>
        <select
          id="invoice-student"
          class="control"
          required
          value={draft.studentId}
          onchange={(e) => {
            draft.studentId = e.currentTarget.value
            studentSelected = studentRows.find((row) => row.id === draft.studentId) ?? null
          }}
          ><option value="">— เลือกนักเรียน —</option
          >{#if studentSelected && !studentRows.some((row) => row.id === studentSelected?.id)}<option
              value={studentSelected.id}>{studentSelected.label}</option
            >{/if}{#each studentRows as row (row.id)}<option value={row.id}>{row.label}</option
            >{/each}</select
        >{#if studentTotal > 25}<div class="row">
            <Button
              variant="default"
              disabled={studentLoading || studentPage === 1}
              onclick={() => loadStudents(studentPage - 1)}>นักเรียนหน้าก่อน</Button
            ><span>{studentPage} / {Math.ceil(studentTotal / 25)}</span><Button
              variant="default"
              disabled={studentLoading || studentPage * 25 >= studentTotal}
              onclick={() => loadStudents(studentPage + 1)}>นักเรียนหน้าถัดไป</Button
            >
          </div>{/if}
      </div>
      <div class="field-grid">
        <label
          >วันที่ออกใบแจ้งหนี้<input
            class="control"
            type="date"
            required
            bind:value={draft.issueDate}
          /></label
        ><label
          >วันครบกำหนด<input
            class="control"
            type="date"
            required
            bind:value={draft.dueDate}
          /></label
        >
      </div>
      <div class="stack">
        <label for="invoice-fee">เพิ่มรายการค่าธรรมเนียม</label>
        <div class="row">
          <input
            class="control"
            aria-label="ค้นหารายการค่าธรรมเนียม"
            bind:value={feeSearch}
            placeholder="ค้นหารหัสหรือชื่อค่าธรรมเนียม"
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void loadFees()
              }
            }}
          /><Button variant="default" disabled={feeLoading} onclick={() => loadFees()}
            >ค้นหาค่าธรรมเนียม</Button
          >
        </div>
        <div class="row">
          <select class="control" id="invoice-fee" bind:value={feeId}
            ><option value="">— เลือกค่าธรรมเนียม —</option>{#each fees as row (row.id)}<option
                value={row.id}>{row.code} · {row.name} · {row.defaultAmount} บาท</option
              >{/each}</select
          ><Button variant="default" disabled={!feeId || draft.items.length >= 100} onclick={add}
            >เพิ่มรายการ</Button
          >
        </div>
        {#if feeTotal > 25}<div class="row">
            <Button
              variant="default"
              disabled={feeLoading || feePage === 1}
              onclick={() => loadFees(feePage - 1)}>ค่าธรรมเนียมหน้าก่อน</Button
            ><span>{feePage} / {Math.ceil(feeTotal / 25)}</span><Button
              variant="default"
              disabled={feeLoading || feePage * 25 >= feeTotal}
              onclick={() => loadFees(feePage + 1)}>ค่าธรรมเนียมหน้าถัดไป</Button
            >
          </div>{/if}
      </div>
      {#if draft.items.length}<div class="lines">
          <table>
            <caption class="sr-only">แก้ไขรายการใบแจ้งหนี้</caption><thead
              ><tr
                ><th>ค่าธรรมเนียม</th><th>รายละเอียด</th><th>จำนวน</th><th>ราคาต่อหน่วย (บาท)</th
                ><th>จัดการ</th></tr
              ></thead
            ><tbody
              >{#each draft.items as item, index (index)}<tr
                  ><td>{names[item.feeTypeId]}</td><td
                    ><input
                      class="control"
                      aria-label={`รายละเอียด ${index + 1}`}
                      maxlength="500"
                      bind:value={item.description}
                    /></td
                  ><td
                    ><input
                      class="control quantity"
                      aria-label={`จำนวน ${index + 1}`}
                      inputmode="decimal"
                      required
                      maxlength="10"
                      bind:value={item.quantity}
                    /></td
                  ><td
                    ><input
                      class="control price"
                      aria-label={`ราคาต่อหน่วย ${index + 1}`}
                      inputmode="decimal"
                      required
                      maxlength="12"
                      bind:value={item.unitPrice}
                    /></td
                  ><td
                    ><Button
                      variant="invisible"
                      aria-label={`ลบรายการ ${index + 1}`}
                      onclick={() => {
                        draft.items.splice(index, 1)
                        savedNotice = ''
                        dirty.set(true)
                      }}>ลบ</Button
                    ></td
                  ></tr
                >{/each}</tbody
            >
          </table>
        </div>{:else}<p class="muted">เพิ่มค่าธรรมเนียม 1–100 รายการก่อนตรวจสอบยอด</p>{/if}
      <p class="muted">
        จำนวนไม่เกิน 3 ตำแหน่งทศนิยม · ราคาและส่วนลดไม่เกิน 2 ตำแหน่ง ·
        แต่ละรายการปัดครึ่งขึ้นเป็นสตางค์ก่อนรวม
      </p>
      <label
        >ส่วนลดรวม (บาท)<input
          class="control price"
          inputmode="decimal"
          maxlength="12"
          required
          bind:value={draft.discount}
        /></label
      ><label
        >หมายเหตุ<textarea class="control" maxlength="1000" rows="2" bind:value={draft.note}
        ></textarea></label
      >
    </fieldset>
    <div class="row">
      <Button type="submit" disabled={pending || !draft.items.length}>ตรวจสอบยอด</Button><Button
        variant="default"
        disabled={pending || !draft.items.length}
        onclick={saveDraft}>บันทึกร่าง</Button
      >
    </div>
    <p class="muted">
      ร่างต้องมีนักเรียน วันที่ และรายการที่ถูกต้อง · บันทึกวันที่ล่วงหน้าได้ ·
      ยังไม่มีเลขที่หรือยอดค้างชำระ
    </p>
  </form>
{/if}
{#if savedNotice}<p role="status">{savedNotice}</p>{/if}
{#if error}<p role="alert" class="error">{error}</p>{/if}{#if pending}<p role="status">
    กำลังทำรายการ…
  </p>{/if}

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  label {
    display: grid;
    gap: 6px;
  }
  select {
    min-width: 0;
  }
  .lines {
    overflow: auto;
  }
  .lines table {
    width: 100%;
    border-collapse: collapse;
  }
  .lines td,
  .lines th {
    text-align: left;
    padding: 8px;
    border-bottom: 1px solid var(--border-muted);
  }
  .quantity {
    width: 110px;
  }
  .price {
    width: 160px;
  }
</style>
