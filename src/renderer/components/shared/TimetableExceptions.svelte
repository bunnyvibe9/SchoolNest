<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import {
    weekdays,
    timetableExceptionSaveSchema,
    type TimetableItem,
    type TimetableExceptionItem,
  } from '../../../shared/schemas/timetable'
  import Button from '../ui/Button.svelte'
  import DataTable from '../ui/DataTable.svelte'
  import Pagination from '../ui/Pagination.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import { unwrap, message } from '../../utils/result'
  import { allowLeave, dirty } from '../../stores/navigation'
  let {
    slot,
    canEdit,
    saving = $bindable(false),
  }: { slot: TimetableItem; canEdit: boolean; saving?: boolean } = $props()
  const labels = { cancel: 'งดเรียน', override: 'ปรับเวลา', restore: 'คืนตารางเดิม' }
  let rows = $state<TimetableExceptionItem[]>([]),
    total = $state(0),
    page = $state(1),
    loading = $state(false),
    error = $state(''),
    notice = $state(''),
    editor = $state(false),
    existing = $state<TimetableExceptionItem | null>(null),
    date = $state(''),
    mode = $state<'cancel' | 'override' | 'restore'>('cancel'),
    startTime = $state(''),
    endTime = $state(''),
    reason = $state('')
  let alive = true,
    request = 0
  async function load(target = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.timetable.exceptions({
          timetableId: slot.id,
          page: target,
          pageSize: 25,
          search: '',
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
  function edit(row: TimetableExceptionItem | null) {
    if (saving || !allowLeave()) return
    existing = row
    date = row?.date ?? ''
    mode = row?.mode ?? 'cancel'
    startTime = row?.startTime ?? slot.startTime
    endTime = row?.endTime ?? slot.endTime
    reason = ''
    editor = true
    error = ''
    notice = ''
    dirty.set(false)
  }
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    saving = true
    error = ''
    try {
      unwrap(
        await window.school.timetable.saveException(
          timetableExceptionSaveSchema.parse({
            timetableId: slot.id,
            date,
            mode,
            startTime: mode === 'override' ? startTime : null,
            endTime: mode === 'override' ? endTime : null,
            reason,
            expectedUpdatedAt: existing?.updatedAt,
            expectedTimetableUpdatedAt: slot.updatedAt,
          }),
        ),
      )
      dirty.set(false)
      editor = false
      notice = 'บันทึกข้อยกเว้นแล้ว'
      await load()
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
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

<div class="stack">
  <p>
    {slot.courseCode} · {slot.classroomName} · {slot.yearName} / {slot.semesterName} · {weekdays[
      slot.weekday - 1
    ]}
    {slot.startTime}–{slot.endTime}
  </p>
  <p class="muted">
    งดเรียนหรือปรับเวลาเฉพาะวันเดิม ไม่เปลี่ยนวันในสัปดาห์ ห้อง หรือผู้สอน ·
    ต้องยกเลิกคาบเช็กชื่อของวันนั้นก่อนแก้ไข · ตารางที่ปิดใช้งานจะไม่เกิดคาบเรียน
  </p>
  {#if !editor}<DataTable
      caption="ข้อยกเว้นตารางเรียน"
      columns={['วันที่ / เวลา', 'รายการ', 'เหตุผล', 'จัดการ']}
      {rows}
      {loading}
      >{#snippet row(item)}<td class="mono"
          >{item.date}{#if item.mode === 'override'}<br />{item.startTime}–{item.endTime}{/if}</td
        ><td>{labels[item.mode]}</td><td class="reason">{item.reason}</td><td
          >{#if canEdit}<Button
              variant="invisible"
              aria-label={`แก้ไขข้อยกเว้น ${item.date}`}
              disabled={saving}
              onclick={() => edit(item)}>แก้ไข</Button
            >{:else}—{/if}</td
        >{/snippet}</DataTable
    ><Pagination
      {page}
      {total}
      pageSize={25}
      onchange={(target) => {
        if (!loading) void load(target)
      }}
    />{#if canEdit}<Button variant="default" onclick={() => edit(null)} disabled={loading}
        >เพิ่มข้อยกเว้น</Button
      >{/if}
  {:else}<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
      <h3>{existing ? 'แก้ไขข้อยกเว้น' : 'เพิ่มข้อยกเว้น'}</h3>
      <FormControl id="exception-date" label="วันที่ปรับตาราง" required
        ><input
          class="control"
          id="exception-date"
          type="date"
          required
          bind:value={date}
          disabled={saving || !!existing}
        /></FormControl
      ><FormControl id="exception-mode" label="รายการปรับตาราง" required
        ><select id="exception-mode" class="control" bind:value={mode} disabled={saving}
          ><option value="cancel">งดเรียน</option><option value="override">ปรับเวลาในวันเดิม</option
          ><option value="restore" disabled={!existing}>คืนตารางเดิม</option></select
        ></FormControl
      >
      {#if mode === 'override'}<div class="field-grid">
          <FormControl id="exception-start" label="เวลาเริ่ม" required
            ><input
              id="exception-start"
              class="control"
              type="time"
              required
              bind:value={startTime}
              disabled={saving}
            /></FormControl
          ><FormControl id="exception-end" label="เวลาสิ้นสุด" required
            ><input
              id="exception-end"
              class="control"
              type="time"
              required
              bind:value={endTime}
              disabled={saving}
            /></FormControl
          >
        </div>{/if}
      <FormControl id="exception-reason" label="เหตุผลการเปลี่ยนแปลง" required
        ><textarea
          id="exception-reason"
          class="control"
          required
          maxlength="1000"
          rows="3"
          bind:value={reason}
          disabled={saving}
        ></textarea></FormControl
      >
      <div class="row">
        <Button
          variant="default"
          disabled={saving}
          onclick={() => {
            if (allowLeave()) {
              editor = false
              error = ''
            }
          }}>กลับรายการ</Button
        ><Button type="submit" disabled={saving}
          >{saving ? 'กำลังบันทึก…' : 'บันทึกข้อยกเว้น'}</Button
        >
      </div>
    </form>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}{#if notice}<p role="status">
      {notice}
    </p>{/if}
</div>

<style>
  .reason {
    white-space: normal;
    overflow-wrap: anywhere;
    max-width: 240px;
    min-width: 100px;
  }
</style>
