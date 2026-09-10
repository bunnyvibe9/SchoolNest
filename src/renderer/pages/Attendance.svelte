<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import {
    sessionLabels,
    type AttendanceSummary,
    type AttendanceDetails,
  } from '../../shared/schemas/attendance'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Badge from '../components/ui/Badge.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import SearchInput from '../components/ui/SearchInput.svelte'
  import Toast from '../components/ui/Toast.svelte'
  import AttendanceCreator from '../components/shared/AttendanceCreator.svelte'
  import AttendanceEditor from '../components/shared/AttendanceEditor.svelte'
  import { unwrap, message } from '../utils/result'
  import { allowLeave, dirty } from '../stores/navigation'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<AttendanceSummary[]>([]),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    date = $state(''),
    status = $state(''),
    loading = $state(false),
    saving = $state(false),
    creating = $state(false),
    selected = $state<AttendanceDetails | null>(null),
    error = $state(''),
    toast = $state('')
  let request = 0,
    alive = true
  async function load(target = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.attendance.findAll({
          page: target,
          pageSize: 25,
          search,
          date: date || undefined,
          status: status ? (status as AttendanceSummary['status']) : undefined,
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
      if (alive && version === request) loading = false
    }
  }
  async function view(id: string) {
    try {
      const result = unwrap(await window.school.attendance.findById(id))
      if (alive) selected = result
    } catch (cause) {
      if (alive) error = message(cause)
    }
  }
  async function updated(record: AttendanceDetails) {
    creating = false
    selected = record
    toast = 'บันทึกการเข้าเรียนแล้ว'
    await load(page)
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

{#if selected}
  <div class="page-header">
    <h1>บันทึกการเข้าเรียน</h1>
    <Button
      variant="default"
      disabled={saving}
      onclick={() => {
        if (allowLeave()) selected = null
      }}>กลับรายการ</Button
    >
  </div>
  {#key selected.updatedAt}<AttendanceEditor
      record={selected}
      {canEdit}
      bind:saving
      onsaved={updated}
    />{/key}
{:else}
  <div class="page-header">
    <div>
      <h1>การเข้าเรียน <span class="muted">{total}</span></h1>
      <p class="muted">เช็กชื่อจากรายชื่อ ณ วันเรียน · บันทึกฉบับร่างก่อนยืนยันครบทุกคน</p>
    </div>
    {#if canEdit}<Button onclick={() => (creating = true)}>สร้างคาบเช็กชื่อ</Button>{/if}
  </div>
  <div class="stack">
    <form
      class="row"
      onsubmit={(event) => {
        event.preventDefault()
        void load()
      }}
    >
      <SearchInput bind:value={search} placeholder="ค้นหารายวิชาหรือห้องเรียน…" /><input
        class="control filter"
        type="date"
        aria-label="กรองวันที่เช็กชื่อ"
        bind:value={date}
      /><select class="control filter" aria-label="สถานะคาบเรียน" bind:value={status}
        ><option value="">ทุกสถานะ</option
        >{#each Object.entries(sessionLabels) as [value, label] (value)}<option {value}
            >{label}</option
          >{/each}</select
      ><Button type="submit" variant="default" disabled={loading}>ค้นหา</Button>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <DataTable
      caption="คาบเช็กชื่อ"
      columns={['วันที่ / เวลา', 'รายวิชา / ห้องเรียน', 'สถานะ', 'จัดการ']}
      {rows}
      {loading}
      >{#snippet row(item)}<td class="mono"
          >{item.date}
          <div class="muted">{item.startTime}–{item.endTime}</div></td
        ><td>{item.label}</td><td
          ><Badge
            label={sessionLabels[item.status]}
            tone={item.status === 'saved'
              ? 'success'
              : item.status === 'cancelled'
                ? 'danger'
                : 'neutral'}
          /></td
        ><td
          ><Button
            variant="invisible"
            onclick={() => view(item.id)}
            aria-label={`เปิดคาบ ${item.date} ${item.startTime}`}>เปิดคาบ</Button
          ></td
        >{/snippet}</DataTable
    >
    <Pagination {page} {total} pageSize={25} onchange={(target) => void load(target)} />
  </div>
{/if}
<Dialog bind:open={creating} title="สร้างคาบเช็กชื่อ" beforeClose={() => !saving && allowLeave()}
  >{#if creating}<AttendanceCreator bind:saving oncreated={updated} />{/if}</Dialog
>

<Toast message={toast} onclose={() => (toast = '')} />

<style>
  .filter {
    max-width: 190px;
  }
  form.row :global(button) {
    flex-shrink: 0;
  }
</style>
