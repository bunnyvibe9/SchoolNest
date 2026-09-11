<script lang="ts">
  import { untrack } from 'svelte'
  import type { EnrollmentDetails } from '../../../shared/schemas/student'
  import AcademicPicker from './AcademicPicker.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import Button from '../ui/Button.svelte'
  import { dirty, allowLeave } from '../../stores/navigation'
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
    mode: 'create' | 'transfer' | 'end' | 'reopen' | 'correct-transfer' | 'cancel-transfer'
    onsaved: () => Promise<void>
    oncancel: () => void
    saving?: boolean
  } = $props()
  let historyId = $state(untrack(() => existing?.history.at(-1)?.id ?? ''))
  const chosen = $derived(existing?.history.find((h) => h.id === historyId)),
    previous = $derived(
      existing?.history[(existing?.history.findIndex((h) => h.id === historyId) ?? 0) - 1],
    )
  let yearId = $state(untrack(() => existing?.academicYearId ?? '')),
    classroomId = $state(
      untrack(() =>
        mode === 'correct-transfer' ? (existing?.history.at(-1)?.classroomId ?? '') : '',
      ),
    ),
    date = $state(
      untrack(() =>
        mode === 'correct-transfer' ? (existing?.history.at(-1)?.startDate ?? '') : '',
      ),
    ),
    reason = $state(''),
    status = $state<'completed' | 'withdrawn'>('completed'),
    error = $state('')
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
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
      else if (existing && mode === 'cancel-transfer')
        unwrap(
          await window.school.enrollments.cancelTransfer({
            id: existing.id,
            expectedUpdatedAt: existing.updatedAt,
            historyId,
            reason,
          }),
        )
      else if (existing && mode === 'correct-transfer')
        unwrap(
          await window.school.enrollments.correctTransfer({
            id: existing.id,
            expectedUpdatedAt: existing.updatedAt,
            historyId,
            classroomId,
            startDate: date,
            reason,
          }),
        )
      else if (existing && mode === 'reopen')
        unwrap(
          await window.school.enrollments.reopen({
            id: existing.id,
            expectedUpdatedAt: existing.updatedAt,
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
  {#if mode === 'correct-transfer' || mode === 'cancel-transfer'}<FormControl
      id="transfer-history"
      label={mode === 'cancel-transfer'
        ? 'รายการย้ายที่ต้องการยกเลิก'
        : 'รายการย้ายที่ต้องการแก้ไข'}
      required
      ><select
        class="control"
        id="transfer-history"
        value={historyId}
        disabled={saving}
        oninput={(event) => event.stopPropagation()}
        onchange={(event) => {
          if (!allowLeave()) {
            event.currentTarget.value = historyId
            return
          }
          historyId = event.currentTarget.value
          const row = existing!.history.find((h) => h.id === historyId)!
          classroomId = row.classroomId
          date = row.startDate
          reason = ''
          error = ''
        }}
        >{#each existing?.history.slice(1) ?? [] as row (row.id)}<option value={row.id}
            >{row.startDate} · {row.classroomName}</option
          >{/each}</select
      ></FormControl
    >
    {#if mode === 'cancel-transfer'}<p class="muted">
        ยกเลิกการย้ายไป {chosen?.classroomName} วันที่ {chosen?.startDate} และคืนช่วงนี้ให้ห้อง {previous?.classroomName}
        จนถึง {chosen?.endDate ?? 'สิ้นปีการศึกษา'} โดยไม่เปลี่ยนสถานะการลงทะเบียนหรือรายการถัดไป ระบบจะเก็บรายการที่ยกเลิกและเหตุผลไว้
        ตรวจความจุและประวัติเช็กชื่อ/คะแนนก่อนบันทึก
      </p>{:else}<p class="muted">
        แก้การย้ายจาก {previous?.classroomName} ไป {chosen?.classroomName} วันที่ {chosen?.startDate}
        ถึง
        {chosen?.endDate ?? 'สิ้นปีการศึกษา'} โดยไม่เปลี่ยนรายการถัดไปหรือสถานะการลงทะเบียน ระบบตรวจความจุและคาบเช็กชื่อ/ใบคะแนนที่ได้รับผลกระทบ
        พร้อมเก็บค่าเดิมในบันทึกตรวจสอบ
      </p>{/if}{/if}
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
  {#if mode !== 'end' && mode !== 'reopen' && mode !== 'cancel-transfer'}<FormControl
      id="enrollment-room"
      label="ห้องเรียน"
      required
      ><AcademicPicker
        kind="classroom"
        id="enrollment-room"
        label="ห้องเรียน"
        value={classroomId}
        parentId={yearId || undefined}
        includeInactive={mode === 'correct-transfer'}
        required
        disabled={saving || !yearId}
        onchange={(id) => {
          classroomId = id
          dirty.set(true)
        }}
      /></FormControl
    >{/if}
  {#if mode === 'reopen'}<p>
      ยกเลิกการสิ้นสุดวันที่ {existing?.endDate} ของห้อง {existing?.history.at(-1)?.classroomName} ปีการศึกษา
      {existing?.yearName}
    </p>
    <p class="muted">
      ใช้แก้การสิ้นสุดที่บันทึกผิด ไม่ใช่การกลับเข้าเรียนหลังเว้นช่วง
      คืนช่วงการอยู่ห้องภายในปีการศึกษาเดิม
      โดยตรวจความจุและประวัติเช็กชื่อ/คะแนนตลอดช่วงที่จะคืนกลับ
      เหตุผลสิ้นสุดเดิมจะเก็บในบันทึกตรวจสอบ
    </p>{:else if mode !== 'cancel-transfer'}<FormControl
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
    >{/if}
  {#if mode === 'end'}<p class="muted">
      วันสิ้นสุดไม่นับรวมในการอยู่ห้องเรียน หากบันทึกผิดให้ใช้การเปิดการลงทะเบียนอีกครั้ง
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
      variant={mode === 'end' || mode === 'cancel-transfer' ? 'danger' : 'primary'}
      loading={saving}
      >{mode === 'end'
        ? 'ยืนยันสิ้นสุดการลงทะเบียน'
        : mode === 'reopen'
          ? 'ยืนยันเปิดการลงทะเบียนอีกครั้ง'
          : mode === 'correct-transfer'
            ? 'ยืนยันแก้ไขการย้ายห้อง'
            : mode === 'cancel-transfer'
              ? 'ยืนยันยกเลิกการย้าย'
              : 'บันทึกการลงทะเบียน'}</Button
    >
  </div>
</form>
