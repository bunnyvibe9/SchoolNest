<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { AttendanceDetails } from '../../../shared/schemas/attendance'
  import Button from '../ui/Button.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import Pagination from '../ui/Pagination.svelte'
  import { unwrap, message } from '../../utils/result'
  import { dirty } from '../../stores/navigation'
  let {
    saving = $bindable(false),
    oncreated,
  }: { saving?: boolean; oncreated: (record: AttendanceDetails) => Promise<void> } = $props()
  let slots = $state<{ id: string; label: string }[]>([]),
    page = $state(1),
    total = $state(0),
    search = $state(''),
    loading = $state(false),
    timetableId = $state(''),
    date = $state(''),
    error = $state('')
  let alive = true,
    request = 0
  async function load(target = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.attendance.slots({ page: target, pageSize: 25, search }),
      )
      if (alive && version === request) {
        slots = result.items
        total = result.total
        page = target
        timetableId = ''
      }
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) loading = false
    }
  }
  async function create(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    saving = true
    error = ''
    try {
      const record = unwrap(await window.school.attendance.create({ timetableId, date }))
      dirty.set(false)
      await oncreated(record)
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
  onMount(() => {
    date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    void load()
  })
  onDestroy(() => {
    alive = false
    request++
  })
</script>

<form class="stack" onsubmit={create} oninput={() => dirty.set(true)}>
  <FormControl id="attendance-slot-search" label="ค้นหาตารางเรียน"
    ><div class="row">
      <input
        id="attendance-slot-search"
        class="control"
        bind:value={search}
        disabled={saving || loading}
        onkeydown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void load()
          }
        }}
      /><Button variant="default" disabled={saving || loading} onclick={() => load()}>ค้นหา</Button>
    </div></FormControl
  >
  <FormControl id="attendance-slot" label="ตารางเรียน" required
    ><select
      id="attendance-slot"
      class="control"
      bind:value={timetableId}
      required
      disabled={saving || loading}
      ><option value="">เลือกตารางเรียน</option>{#each slots as slot (slot.id)}<option
          value={slot.id}>{slot.label}</option
        >{/each}</select
    ></FormControl
  >
  {#if total > 25}<Pagination
      {page}
      {total}
      pageSize={25}
      onchange={(target) => void load(target)}
    />{/if}
  <FormControl id="attendance-date" label="วันที่เช็กชื่อ" required
    ><input
      id="attendance-date"
      class="control"
      type="date"
      bind:value={date}
      required
      disabled={saving}
    /></FormControl
  >
  <p class="muted">
    รายชื่อจะยึดตามประวัติห้องเรียน ณ วันที่เลือก และไม่เปลี่ยนตามการย้ายห้องหรือแก้ชื่อภายหลัง
    ไม่อนุญาตให้สร้างล่วงหน้า
  </p>
  {#if loading}<p role="status">กำลังค้นหา…</p>{/if}{#if error}<p class="error" role="alert">
      {error}
    </p>{/if}
  <div class="form-actions">
    <Button type="submit" disabled={saving || loading}
      >{saving ? 'กำลังสร้าง…' : 'สร้างคาบเช็กชื่อ'}</Button
    >
  </div>
</form>
