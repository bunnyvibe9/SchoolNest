<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { feeSaveSchema, type FeeItem, type FeeSaveInput } from '../../shared/schemas/billing'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import { dirty, allowLeave } from '../stores/navigation'
  import { unwrap, message } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<FeeItem[]>([]),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    status = $state(''),
    busy = $state(false),
    open = $state(false),
    error = $state(''),
    draft = $state<FeeSaveInput>({ code: '', name: '', defaultAmount: '0.00', active: true })
  let alive = true,
    request = 0
  async function load(target = 1) {
    const version = ++request
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.billing.fees({
          page: target,
          pageSize: 25,
          search,
          ...(status ? { active: status === 'active' } : {}),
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
  function edit(row?: FeeItem) {
    draft = row
      ? {
          id: row.id,
          expectedUpdatedAt: row.updatedAt,
          code: row.code,
          name: row.name,
          defaultAmount: row.defaultAmount,
          active: row.active,
        }
      : { code: '', name: '', defaultAmount: '0.00', active: true }
    error = ''
    dirty.set(false)
    open = true
  }
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (busy || !canEdit) return
    const parsed = feeSaveSchema.safeParse(draft)
    if (!parsed.success) {
      error = parsed.error.issues.map((i) => i.message).join(' · ')
      return
    }
    busy = true
    error = ''
    try {
      unwrap(await window.school.billing.saveFee(parsed.data))
      if (alive) {
        dirty.set(false)
        open = false
        await load(page)
      }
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
    dirty.set(false)
  })
</script>

<div class="page-header">
  <div>
    <h1>ประเภทค่าธรรมเนียม</h1>
    <p class="muted">กำหนดราคาเริ่มต้นสำหรับใบแจ้งหนี้ · การแก้ไขไม่เปลี่ยนเอกสารที่ออกแล้ว</p>
  </div>
  {#if canEdit}<Button disabled={busy} onclick={() => edit()}>เพิ่มค่าธรรมเนียม</Button>{/if}
</div>
<form
  class="toolbar"
  onsubmit={(e) => {
    e.preventDefault()
    void load()
  }}
>
  <input
    class="control"
    aria-label="ค้นหาค่าธรรมเนียม"
    placeholder="ค้นหารหัสหรือชื่อ"
    bind:value={search}
  /><select
    class="control"
    aria-label="สถานะค่าธรรมเนียม"
    bind:value={status}
    disabled={busy}
    onchange={() => load()}
    ><option value="">ทุกสถานะ</option><option value="active">เปิดใช้งาน</option><option
      value="inactive">ปิดใช้งาน</option
    ></select
  ><Button type="submit" variant="default" disabled={busy}>ค้นหา</Button>
</form>
<DataTable
  caption="ประเภทค่าธรรมเนียม"
  columns={['รหัส', 'ชื่อ', 'ราคาเริ่มต้น (บาท)', 'สถานะ', ...(canEdit ? ['จัดการ'] : [])]}
  {rows}
  >{#snippet row(item)}<td class="mono">{item.code}</td><td>{item.name}</td><td class="mono"
      >{item.defaultAmount}</td
    ><td>{item.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</td>{#if canEdit}<td
        ><Button
          variant="invisible"
          disabled={busy}
          aria-label={`แก้ไข ${item.code}`}
          onclick={() => edit(item)}>แก้ไข</Button
        ></td
      >{/if}{/snippet}</DataTable
>
<Pagination
  {page}
  {total}
  pageSize={25}
  onchange={(target) => {
    if (!busy) void load(target)
  }}
/>
{#if !open && error}<p class="error" role="alert">{error}</p>{/if}
<Dialog
  bind:open
  title={draft.id ? 'แก้ไขค่าธรรมเนียม' : 'เพิ่มค่าธรรมเนียม'}
  beforeClose={() => !busy && allowLeave()}
  >{#if open}<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
      <fieldset class="stack" disabled={busy}>
        <label
          >รหัสค่าธรรมเนียม<input
            class="control"
            required
            maxlength="40"
            bind:value={draft.code}
          /></label
        ><label
          >ชื่อค่าธรรมเนียม<input
            class="control"
            required
            maxlength="200"
            bind:value={draft.name}
          /></label
        ><label
          >ราคาเริ่มต้น (บาท)<input
            class="control"
            required
            inputmode="decimal"
            maxlength="12"
            bind:value={draft.defaultAmount}
          /></label
        ><label class="row"
          ><input type="checkbox" bind:checked={draft.active} />เปิดใช้งานค่าธรรมเนียม</label
        >
      </fieldset>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div><Button type="submit" disabled={busy}>บันทึกค่าธรรมเนียม</Button></div>
    </form>{/if}</Dialog
>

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
</style>
