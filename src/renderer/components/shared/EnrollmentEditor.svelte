<script lang="ts">
  import { untrack } from 'svelte'
  import type { EnrollmentDetails } from '../../../shared/schemas/student'
  import AcademicPicker from './AcademicPicker.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import Button from '../ui/Button.svelte'
  import { dirty } from '../../stores/navigation'
  import { unwrap, message } from '../../utils/result'
  let {
    studentId,
    existing,
    mode,
    onsaved,
    oncancel,
    saving = $bindable(false),
  }: {
    studentId: string
    existing: EnrollmentDetails | null
    mode: 'create' | 'transfer' | 'end'
    onsaved: () => Promise<void>
    oncancel: () => void
    saving?: boolean
  } = $props()
  let yearId = $state(untrack(() => existing?.academicYearId ?? '')),
    classroomId = $state(''),
    date = $state(''),
    reason = $state(''),
    status = $state<'completed' | 'withdrawn'>('completed'),
    error = $state('')
  async function save(event: SubmitEvent) {
    event.preventDefault()
    saving = true
    error = ''
    try {
      if (mode === 'create')
        unwrap(
          await window.school.enrollments.create({
            studentId,
            academicYearId: yearId,
            classroomId,
            startDate: date,
          }),
        )
      else if (existing && mode === 'transfer')
        unwrap(
          await window.school.enrollments.transfer({
            id: existing.id,
            expectedUpdatedAt: existing.updatedAt,
            classroomId,
            startDate: date,
            reason,
          }),
        )
      else if (existing)
        unwrap(
          await window.school.enrollments.end({
            id: existing.id,
            expectedUpdatedAt: existing.updatedAt,
            endDate: date,
            status,
            reason,
          }),
        )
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
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if mode === 'create'}<FormControl id="enrollment-year" label="ปีการศึกษา" required
      ><AcademicPicker
        kind="year"
        id="enrollment-year"
        label="ปีการศึกษา"
        value={yearId}
        required
        disabled={saving}
        onchange={(id) => {
          yearId = id
          classroomId = ''
          dirty.set(true)
        }}
      /></FormControl
    >{/if}
  {#if mode !== 'end'}<FormControl id="enrollment-room" label="ห้องเรียน" required
      ><AcademicPicker
        kind="classroom"
        id="enrollment-room"
        label="ห้องเรียน"
        value={classroomId}
        parentId={yearId || undefined}
        required
        disabled={saving || !yearId}
        onchange={(id) => {
          classroomId = id
          dirty.set(true)
        }}
      /></FormControl
    >{/if}
  <FormControl
    id="enrollment-date"
    label={mode === 'end' ? 'สิ้นสุดตั้งแต่วันที่' : 'มีผลตั้งแต่วันที่'}
    required
    ><input
      class="control"
      id="enrollment-date"
      type="date"
      bind:value={date}
      required
      disabled={saving}
    /></FormControl
  >
  {#if mode === 'end'}<p class="muted">
      วันสิ้นสุดไม่นับรวมในการอยู่ห้องเรียน และไม่สามารถแก้ไขรายการที่สิ้นสุดแล้ว
    </p>
    <FormControl id="enrollment-status" label="ผลการลงทะเบียน"
      ><select class="control" id="enrollment-status" bind:value={status} disabled={saving}
        ><option value="completed">จบปีการศึกษา</option><option value="withdrawn"
          >ถอนการลงทะเบียน</option
        ></select
      ></FormControl
    >{/if}
  {#if mode !== 'create'}<FormControl id="enrollment-reason" label="เหตุผล" required
      ><textarea
        class="control"
        id="enrollment-reason"
        bind:value={reason}
        required
        maxlength="1000"
        disabled={saving}
      ></textarea></FormControl
    >{/if}
  <div class="dialog-actions">
    <Button variant="default" disabled={saving} onclick={oncancel}>ยกเลิก</Button><Button
      type="submit"
      variant={mode === 'end' ? 'danger' : 'primary'}
      loading={saving}>{mode === 'end' ? 'ยืนยันสิ้นสุดการลงทะเบียน' : 'บันทึกการลงทะเบียน'}</Button
    >
  </div>
</form>
