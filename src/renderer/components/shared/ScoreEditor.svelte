<script lang="ts">
  import { onMount } from 'svelte'
  import type { ScoreSheetDetails } from '../../../shared/schemas/scores'
  import Button from '../ui/Button.svelte'
  import DataTable from '../ui/DataTable.svelte'
  import Pagination from '../ui/Pagination.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import { dirty } from '../../stores/navigation'
  import { unwrap, message } from '../../utils/result'
  let {
    sheet,
    canEdit = false,
    saving = $bindable(false),
    onsaved,
  }: {
    sheet: ScoreSheetDetails
    canEdit?: boolean
    saving?: boolean
    onsaved: (sheet: ScoreSheetDetails) => Promise<void>
  } = $props()
  // Preserve raw decimal text across pages; number inputs turn malformed edits into empty values.
  let entries = $state<{ id: string; studentCode: string; studentName: string; value: string }[]>(
      [],
    ),
    page = $state(1),
    error = $state(''),
    reason = $state('')
  const mutable = $derived(canEdit && !sheet.cancelled && !sheet.finalized && !saving)
  const editable = $derived(mutable && sheet.assessmentActive)
  onMount(() => {
    entries = sheet.entries.map((row) => ({
      id: row.studentId,
      studentCode: row.studentCode,
      studentName: row.studentName,
      value: row.score ?? '',
    }))
  })
  async function save() {
    if (saving) return
    saving = true
    error = ''
    try {
      const result = unwrap(
        await window.school.scores.save({
          id: sheet.id,
          expectedUpdatedAt: sheet.updatedAt,
          entries: entries.map((row) => ({
            studentId: row.id,
            score: row.value === '' ? null : row.value,
          })),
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
  async function cancel() {
    if (
      saving ||
      !reason.trim() ||
      !window.confirm('ยกเลิกใบคะแนนและทิ้งการแก้ไขที่ยังไม่บันทึก? คะแนนเดิมจะยังอยู่ในประวัติ')
    )
      return
    saving = true
    error = ''
    try {
      const result = unwrap(
        await window.school.scores.cancel({
          id: sheet.id,
          expectedUpdatedAt: sheet.updatedAt,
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

<form
  class="stack"
  onsubmit={(event) => {
    event.preventDefault()
    void save()
  }}
>
  <h2>{sheet.assessmentName}</h2>
  <p class="muted">
    รายชื่อ ณ {sheet.rosterDate} · คะแนนเต็ม {sheet.maxScore} · ช่องว่างหมายถึงยังไม่มีคะแนน ไม่ใช่ศูนย์
  </p>
  <div oninput={() => dirty.set(true)}>
    <DataTable
      caption="ใบคะแนน"
      columns={['รหัสนักเรียน', 'ชื่อ ณ วันสร้างใบคะแนน', 'คะแนน']}
      rows={entries.slice((page - 1) * 25, page * 25)}
      >{#snippet row(entry)}<td class="mono">{entry.studentCode}</td><td>{entry.studentName}</td><td
          >{#if editable}<input
              class="control score"
              type="text"
              inputmode="decimal"
              maxlength="8"
              pattern={'[0-9]+([.][0-9]{1,2})?'}
              aria-label={`คะแนน ${entry.studentCode}`}
              value={entry.value}
              oninput={(e) => (entry.value = e.currentTarget.value)}
            />{:else}{entry.value || 'ยังไม่มีคะแนน'}{/if}</td
        >{/snippet}</DataTable
    >
  </div>
  <Pagination {page} total={entries.length} pageSize={25} onchange={(target) => (page = target)} />
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  {#if editable}<div class="form-actions"><Button type="submit">บันทึกคะแนน</Button></div>{/if}
  {#if !sheet.assessmentActive}<p class="muted">
      รายการประเมินปิดใช้งานแล้ว ไม่สามารถแก้ไขคะแนนได้
    </p>{/if}
  {#if mutable}<FormControl id="score-cancel-reason" label="เหตุผลยกเลิกใบคะแนน"
      ><input
        id="score-cancel-reason"
        class="control"
        maxlength="1000"
        bind:value={reason}
      /></FormControl
    >
    <div>
      <Button variant="danger" disabled={!reason.trim()} onclick={cancel}>ยกเลิกใบคะแนน</Button>
    </div>{:else}<p class="muted">
      {sheet.cancelled
        ? 'ใบคะแนนถูกยกเลิกแล้ว'
        : sheet.finalized
          ? 'ผลการเรียนสรุปแล้ว ต้องเปิดแก้ไขก่อนเปลี่ยนคะแนน'
          : 'ใบคะแนนอ่านอย่างเดียว'}
    </p>{/if}
</form>

<style>
  .score {
    max-width: 160px;
  }
</style>
