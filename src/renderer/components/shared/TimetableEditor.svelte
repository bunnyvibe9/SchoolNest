<script lang="ts">
  import { onMount } from 'svelte'
  import type { TimetableItem } from '../../../shared/schemas/timetable'
  import { weekdays, timetableSaveSchema } from '../../../shared/schemas/timetable'
  import AcademicPicker from './AcademicPicker.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import Button from '../ui/Button.svelte'
  import Checkbox from '../ui/Checkbox.svelte'
  import { unwrap, message } from '../../utils/result'
  import { dirty } from '../../stores/navigation'
  let {
    existing,
    saving = $bindable(false),
    onsaved,
  }: { existing: TimetableItem | null; saving?: boolean; onsaved: () => Promise<void> } = $props()
  let courseId = $state(''),
    weekday = $state(1),
    startTime = $state('09:00'),
    endTime = $state('10:00'),
    active = $state(true),
    error = $state('')
  onMount(() => {
    if (existing) {
      courseId = existing.courseId
      weekday = existing.weekday
      startTime = existing.startTime
      endTime = existing.endTime
      active = existing.active
    }
  })
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    saving = true
    error = ''
    try {
      const input = timetableSaveSchema.parse({
        id: existing?.id,
        expectedUpdatedAt: existing?.updatedAt,
        courseId,
        weekday,
        startTime,
        endTime,
        active,
      })
      unwrap(await window.school.timetable.save(input))
      dirty.set(false)
      await onsaved()
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
</script>

<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
  <FormControl id="timetable-course" label="รายวิชา" required
    ><AcademicPicker
      id="timetable-course"
      label="รายวิชา"
      kind="course"
      value={courseId}
      required
      disabled={saving || !!existing}
      onchange={(id) => {
        courseId = id
        dirty.set(true)
      }}
    /></FormControl
  >
  <p class="muted">
    เรียนซ้ำทุกสัปดาห์ตลอดภาคเรียน ใช้ห้องและผู้สอนทั้งหมดของรายวิชา รวมครูผู้ช่วย
  </p>
  <FormControl id="timetable-day" label="วันเรียน" required
    ><select id="timetable-day" class="control" bind:value={weekday} disabled={saving}
      >{#each weekdays as day, index (day)}<option value={index + 1}>{day}</option>{/each}</select
    ></FormControl
  >
  <div class="form-grid">
    <FormControl id="timetable-start" label="เวลาเริ่ม" required
      ><input
        id="timetable-start"
        class="control"
        type="time"
        step="60"
        bind:value={startTime}
        required
        disabled={saving}
      /></FormControl
    ><FormControl id="timetable-end" label="เวลาสิ้นสุด" required
      ><input
        id="timetable-end"
        class="control"
        type="time"
        step="60"
        bind:value={endTime}
        required
        disabled={saving}
      /></FormControl
    >
  </div>
  <Checkbox bind:checked={active} label="เปิดใช้งานตารางเรียน" disabled={saving} />
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="form-actions">
    <Button type="submit" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึกตารางเรียน'}</Button>
  </div>
</form>
