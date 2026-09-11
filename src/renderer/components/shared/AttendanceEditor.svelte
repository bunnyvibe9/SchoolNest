<script lang="ts">
  import { onMount } from 'svelte'
  import {
    attendanceLabels,
    sessionLabels,
    type AttendanceDetails,
    type AttendanceEntry,
  } from '../../../shared/schemas/attendance'
  import Button from '../ui/Button.svelte'
  import Badge from '../ui/Badge.svelte'
  import DataTable from '../ui/DataTable.svelte'
  import Pagination from '../ui/Pagination.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import { unwrap, message } from '../../utils/result'
  import { dirty } from '../../stores/navigation'
  let {
    record,
    canEdit = false,
    saving = $bindable(false),
    onsaved,
  }: {
    record: AttendanceDetails
    canEdit?: boolean
    saving?: boolean
    onsaved: (record: AttendanceDetails) => Promise<void>
  } = $props()
  let entries = $state<(AttendanceEntry & { id: string })[]>([]),
    page = $state(1),
    error = $state(''),
    reason = $state('')
  const editable = $derived(canEdit && record.status === 'draft' && !saving),
    unmarked = $derived(entries.filter((e) => e.status === null).length)
  onMount(() => {
    entries = record.entries.map((e) => ({ ...e, id: e.studentId }))
  })
  async function save(complete: boolean) {
    if (saving) return
    saving = true
    error = ''
    try {
      const result = unwrap(
        await window.school.attendance.save({
          id: record.id,
          expectedUpdatedAt: record.updatedAt,
          complete,
          entries: entries.map(({ studentId, status, note }) => ({ studentId, status, note })),
        }),
      )
      dirty.set(false)
      await onsaved(result)
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
  async function transition(action: 'reopen' | 'cancel') {
    if (saving || !reason.trim()) return
    if (
      action === 'cancel' &&
      !window.confirm(
        'ยกเลิกคาบเช็กชื่อนี้และทิ้งการแก้ไขที่ยังไม่บันทึก? ประวัติเดิมจะยังอยู่ แต่ไม่สามารถเปิดแก้ไขคาบที่ยกเลิกได้',
      )
    )
      return
    saving = true
    error = ''
    try {
      const result = unwrap(
        await window.school.attendance.transition({
          id: record.id,
          expectedUpdatedAt: record.updatedAt,
          action,
          reason,
        }),
      )
      dirty.set(false)
      await onsaved(result)
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
</script>

<div class="stack">
  <div class="row">
    <Badge
      label={sessionLabels[record.status]}
      tone={record.status === 'saved'
        ? 'success'
        : record.status === 'cancelled'
          ? 'danger'
          : 'neutral'}
    /><span class="mono">{record.date} · {record.startTime}–{record.endTime}</span>
  </div>
  <p>{record.label}</p>
  {#if record.creationNote}<p class="muted">
      {record.timetableId ? 'เหตุผลปรับตาราง' : 'เหตุผลคาบนอกตาราง'}: {record.creationNote}
    </p>{/if}
  <p class="muted">
    รายชื่อบันทึกไว้ {entries.length} คน · ยังไม่ระบุ {unmarked} คน — ช่องว่างไม่ใช่ขาดเรียน
  </p>
  {#if editable}<div>
      <Button
        variant="default"
        disabled={!unmarked}
        onclick={() => {
          entries = entries.map((e) => (e.status === null ? { ...e, status: 'present' } : e))
          dirty.set(true)
        }}>ระบุช่องว่างเป็นมาเรียน</Button
      >
    </div>{/if}
  <div oninput={() => dirty.set(true)}>
    <DataTable
      caption="รายชื่อเช็กชื่อ"
      columns={['รหัสนักเรียน', 'ชื่อ ณ วันสร้างคาบ', 'สถานะ', 'หมายเหตุ']}
      rows={entries.slice((page - 1) * 25, page * 25)}
      >{#snippet row(entry)}<td class="mono">{entry.studentCode}</td><td>{entry.studentName}</td><td
          >{#if editable}<select
              class="control"
              aria-label={`สถานะ ${entry.studentCode}`}
              bind:value={entry.status}
              ><option value={null}>ยังไม่ระบุ</option
              >{#each Object.entries(attendanceLabels) as [status, label] (status)}<option
                  value={status}>{label}</option
                >{/each}</select
            >{:else}{entry.status ? attendanceLabels[entry.status] : 'ยังไม่ระบุ'}{/if}</td
        ><td
          >{#if editable}<input
              class="control"
              aria-label={`หมายเหตุ ${entry.studentCode}`}
              maxlength="500"
              bind:value={entry.note}
            />{:else}{entry.note || '—'}{/if}</td
        >{/snippet}</DataTable
    >
  </div>
  <Pagination {page} total={entries.length} pageSize={25} onchange={(target) => (page = target)} />
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if canEdit && record.status === 'draft'}<div class="form-actions">
      <Button variant="default" disabled={saving} onclick={() => save(false)}>บันทึกฉบับร่าง</Button
      ><Button disabled={saving || unmarked > 0} onclick={() => save(true)}>บันทึกสมบูรณ์</Button>
    </div>{/if}
  {#if record.reason}<p class="muted">เหตุผลล่าสุด: {record.reason}</p>{/if}
  {#if canEdit && record.status !== 'cancelled'}<FormControl
      id="attendance-reason"
      label="เหตุผลสำหรับเปิดแก้ไขหรือยกเลิก"
      ><input
        id="attendance-reason"
        class="control"
        bind:value={reason}
        maxlength="1000"
        disabled={saving}
      /></FormControl
    >
    <div class="row">
      {#if record.status === 'saved'}<Button
          variant="default"
          disabled={saving || !reason.trim()}
          onclick={() => transition('reopen')}>เปิดแก้ไข</Button
        >{/if}<Button
        variant="danger"
        disabled={saving || !reason.trim()}
        onclick={() => transition('cancel')}>ยกเลิกคาบเรียน</Button
      >
    </div>{/if}
</div>
