<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { weekdays, type TimetableItem } from '../../shared/schemas/timetable'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Badge from '../components/ui/Badge.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import SearchInput from '../components/ui/SearchInput.svelte'
  import Toast from '../components/ui/Toast.svelte'
  import AcademicPicker from '../components/shared/AcademicPicker.svelte'
  import TimetableExceptions from '../components/shared/TimetableExceptions.svelte'
  import TimetableEditor from '../components/shared/TimetableEditor.svelte'
  import { unwrap, message } from '../utils/result'
  import { allowLeave, dirty } from '../stores/navigation'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<TimetableItem[]>([]),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    semesterId = $state(''),
    weekday = $state(''),
    active = $state('true'),
    loading = $state(false),
    saving = $state(false),
    exceptionOpen = $state(false),
    exceptionSlot = $state<TimetableItem | null>(null),
    open = $state(false),
    selected = $state<TimetableItem | null>(null),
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
        await window.school.timetable.findAll({
          page: target,
          pageSize: 25,
          search,
          semesterId: semesterId || undefined,
          weekday: weekday ? Number(weekday) : undefined,
          active: active === 'all' ? undefined : active === 'true',
        }),
      )
      if (!alive || version !== request) return
      rows = result.items
      total = result.total
      page = target
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) loading = false
    }
  }
  async function edit(id: string) {
    try {
      const row = unwrap(await window.school.timetable.findById(id))
      if (alive) {
        selected = row
        open = true
      }
    } catch (cause) {
      if (alive) error = message(cause)
    }
  }
  async function saved() {
    open = false
    toast = 'บันทึกตารางเรียนแล้ว'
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

<div class="page-header">
  <div>
    <h1>ตารางเรียน <span class="muted">{total}</span></h1>
    <p class="muted">ตารางรายสัปดาห์ · ตรวจเวลาทับซ้อนของห้องเรียนและผู้สอนก่อนบันทึก</p>
  </div>
  {#if canEdit}<Button
      onclick={() => {
        selected = null
        open = true
      }}>เพิ่มตารางเรียน</Button
    >{/if}
</div>
<div class="stack">
  <div class="term-filter">
    <label for="timetable-term">กรองภาคเรียน</label><AcademicPicker
      id="timetable-term"
      label="กรองภาคเรียน"
      kind="semester"
      value={semesterId}
      includeInactive
      onchange={(id) => {
        semesterId = id
        void load()
      }}
    />
  </div>
  <form
    class="row"
    onsubmit={(event) => {
      event.preventDefault()
      void load()
    }}
  >
    <SearchInput bind:value={search} placeholder="ค้นหารายวิชาหรือห้องเรียน…" /><select
      class="control filter"
      aria-label="กรองวันเรียน"
      bind:value={weekday}
      ><option value="">ทุกวัน</option>{#each weekdays as day, index (day)}<option
          value={String(index + 1)}>{day}</option
        >{/each}</select
    ><select class="control filter" aria-label="สถานะตารางเรียน" bind:value={active}
      ><option value="true">เปิดใช้งาน</option><option value="false">ปิดใช้งาน</option><option
        value="all">ทุกสถานะ</option
      ></select
    ><Button type="submit" variant="default" disabled={loading}>ค้นหา</Button>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <DataTable
    caption="ตารางเรียน"
    columns={['วัน / เวลา', 'รายวิชา', 'ห้องเรียน', 'ปี / ภาคเรียน', 'สถานะ', 'จัดการ']}
    {rows}
    {loading}
    >{#snippet row(item)}<td
        >{weekdays[item.weekday - 1]}
        <div class="mono muted">{item.startTime}–{item.endTime}</div></td
      ><td
        >{item.subjectName}
        <div class="mono muted">{item.courseCode}</div></td
      ><td>{item.classroomName}</td><td>{item.yearName} / {item.semesterName}</td><td
        ><Badge
          tone={item.active ? 'success' : 'neutral'}
          label={item.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
        /></td
      ><td
        >{#if canEdit}<Button
            variant="invisible"
            aria-label={`แก้ไขตารางเรียน ${item.courseCode} ${item.startTime}`}
            onclick={() => edit(item.id)}>แก้ไข</Button
          >{:else}<span class="muted">อ่านอย่างเดียว</span>{/if}<Button
          variant="invisible"
          aria-label={`ข้อยกเว้น ${item.courseCode} ${item.startTime}`}
          onclick={() => {
            exceptionSlot = item
            exceptionOpen = true
          }}>ข้อยกเว้น</Button
        ></td
      >{/snippet}</DataTable
  >
  <Pagination {page} {total} pageSize={25} onchange={(target) => void load(target)} />
</div>
<Dialog
  bind:open={exceptionOpen}
  title="ข้อยกเว้นรายวัน"
  beforeClose={() => !saving && allowLeave()}
  >{#if exceptionOpen && exceptionSlot}<TimetableExceptions
      slot={exceptionSlot}
      {canEdit}
      bind:saving
    />{/if}</Dialog
>
<Dialog
  bind:open
  title={selected ? 'แก้ไขตารางเรียน' : 'เพิ่มตารางเรียน'}
  beforeClose={() => !saving && allowLeave()}
  >{#if open}<TimetableEditor existing={selected} bind:saving onsaved={saved} />{/if}</Dialog
><Toast message={toast} onclose={() => (toast = '')} />

<style>
  .term-filter {
    max-width: 460px;
    display: grid;
    gap: 6px;
  }
  .filter {
    max-width: 160px;
  }
  form.row :global(button) {
    flex-shrink: 0;
  }
</style>
