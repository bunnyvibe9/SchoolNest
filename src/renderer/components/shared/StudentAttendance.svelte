<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import {
    attendanceLabels,
    sessionLabels,
    type StudentAttendanceItem,
  } from '../../../shared/schemas/attendance'
  import Button from '../ui/Button.svelte'
  import DataTable from '../ui/DataTable.svelte'
  import Pagination from '../ui/Pagination.svelte'
  import { unwrap, message } from '../../utils/result'
  let { studentId }: { studentId: string } = $props()
  let rows = $state<StudentAttendanceItem[]>([]),
    page = $state(1),
    total = $state(0),
    search = $state(''),
    date = $state(''),
    status = $state<'' | 'draft' | 'saved' | 'cancelled'>(''),
    loading = $state(false),
    error = $state('')
  let alive = true,
    request = 0
  async function load(target = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.attendance.history({
          studentId,
          page: target,
          pageSize: 25,
          search,
          ...(date ? { date } : {}),
          ...(status ? { status } : {}),
        }),
      )
      if (alive && request === version) {
        rows = result.items
        page = target
        total = result.total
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
  <h2>ประวัติการเข้าเรียน</h2>
  <p class="muted">
    แสดงเฉพาะคาบที่มีสิทธิ์เข้าถึง รวมคาบนอกตาราง · ยังไม่ระบุไม่ใช่ขาดเรียน ·
    คาบยกเลิกเก็บไว้เป็นประวัติ
  </p>
  <form
    class="toolbar"
    onsubmit={(event) => {
      event.preventDefault()
      void load()
    }}
  >
    <input
      class="control"
      aria-label="ค้นหาประวัติการเข้าเรียน"
      placeholder="ค้นหารายวิชาหรือหมายเหตุ"
      bind:value={search}
    /><input
      class="control"
      aria-label="วันที่ในประวัติการเข้าเรียน"
      type="date"
      bind:value={date}
    /><select class="control" aria-label="สถานะคาบในประวัติ" bind:value={status}
      ><option value="">ทุกสถานะคาบ</option
      >{#each Object.entries(sessionLabels) as [value, label] (value)}<option {value}
          >{label}</option
        >{/each}</select
    ><Button type="submit" variant="default" disabled={loading}>ค้นหา</Button>
  </form>
  <DataTable
    caption="ประวัติการเข้าเรียนของนักเรียน"
    columns={[
      'วันที่ / เวลา',
      'รายวิชา / ชื่อ ณ วันบันทึก',
      'สถานะนักเรียน',
      'สถานะคาบ',
      'หมายเหตุ',
    ]}
    {rows}
    {loading}
    >{#snippet row(item)}<td
        >{item.date}<br /><span class="mono">{item.startTime}–{item.endTime}</span></td
      ><td class="course"
        >{item.label}<br /><span class="muted">{item.studentCode} · {item.studentName}</span></td
      ><td>{item.studentStatus ? attendanceLabels[item.studentStatus] : 'ยังไม่ระบุ'}</td><td
        >{sessionLabels[item.status]}</td
      ><td class="note"
        >{item.note || '—'}{#if item.creationNote}<br />{item.creationNote}{/if}{#if item.reason}<br
          />เหตุผลล่าสุด: {item.reason}{/if}</td
      >{/snippet}</DataTable
  >
  <Pagination
    {page}
    {total}
    pageSize={25}
    onchange={(target) => {
      if (!loading) void load(target)
    }}
  />
  {#if error}<p class="error" role="alert">{error}</p>{/if}<a href="#/attendance"
    >ไปจัดการการเข้าเรียน</a
  >
</div>

<style>
  .toolbar {
    display: grid;
    grid-template-columns: minmax(160px, 1fr) 160px 160px auto;
    gap: 8px;
    align-items: center;
  }
  .course,
  .note {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .course {
    min-width: 180px;
    max-width: 280px;
  }
  .note {
    min-width: 140px;
    max-width: 240px;
  }
</style>
