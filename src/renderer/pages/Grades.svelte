<script lang="ts">
  import { onDestroy } from 'svelte'
  import type {
    GradeBook,
    GradePreview,
    GradeSnapshot,
    ScoreSheetDetails,
  } from '../../shared/schemas/scores'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Badge from '../components/ui/Badge.svelte'
  import AcademicPicker from '../components/shared/AcademicPicker.svelte'
  import ScoreEditor from '../components/shared/ScoreEditor.svelte'
  import { unwrap, message } from '../utils/result'
  import { dirty, allowLeave } from '../stores/navigation'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let courseId = $state(''),
    book = $state<GradeBook | null>(null),
    sheet = $state<ScoreSheetDetails | null>(null),
    preview = $state<GradePreview | null>(null),
    snapshot = $state<GradeSnapshot | null>(null),
    viewedRevisionId = $state(''),
    rosterDate = $state(''),
    reason = $state(''),
    busy = $state(false),
    saving = $state(false),
    error = $state(''),
    page = $state(1)
  let alive = true,
    request = 0
  const finalized = $derived(book?.revisions.find((row) => row.reopenedAt === null)),
    activeSheets = $derived(book?.sheets.filter((row) => !row.cancelled) ?? [])
  async function load() {
    const version = ++request
    book = null
    sheet = null
    preview = null
    snapshot = null
    viewedRevisionId = ''
    reason = ''
    error = ''
    if (!courseId) return
    busy = true
    try {
      const result = unwrap(await window.school.scores.book(courseId))
      if (alive && version === request) {
        book = result
        rosterDate = result.sheets.find((row) => !row.cancelled)?.rosterDate ?? ''
      }
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) busy = false
    }
  }
  async function openSheet(id: string) {
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.scores.get(id))
      if (alive) sheet = result
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  async function create(assessmentId: string) {
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.scores.create({ assessmentId, rosterDate }))
      await load()
      if (alive) sheet = result
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  async function saved(result: ScoreSheetDetails) {
    await load()
    if (alive) sheet = result
  }
  async function showPreview() {
    viewedRevisionId = ''
    busy = true
    error = ''
    preview = null
    snapshot = null
    try {
      const result = unwrap(await window.school.scores.preview(courseId))
      if (alive) {
        preview = result
        snapshot = result.snapshot
        page = 1
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  async function finalize() {
    if (
      !preview ||
      !window.confirm('ยืนยันสรุปผลการเรียน? คะแนนและรายการประเมินจะถูกล็อกจนกว่าจะเปิดแก้ไข')
    )
      return
    busy = true
    error = ''
    try {
      const id = unwrap(
        await window.school.scores.finalize({ courseId, fingerprint: preview.fingerprint }),
      )
      await load()
      const result = unwrap(await window.school.scores.revision(id))
      if (alive) {
        snapshot = result
        viewedRevisionId = id
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  async function viewRevision(id: string) {
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.scores.revision(id))
      if (alive) {
        preview = null
        viewedRevisionId = id
        snapshot = result
        page = 1
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  async function reopen() {
    if (!finalized || !reason.trim()) return
    busy = true
    error = ''
    try {
      unwrap(await window.school.scores.reopen({ id: finalized.id, reason }))
      await load()
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  onDestroy(() => {
    alive = false
    request++
    dirty.set(false)
  })
</script>

{#if sheet}
  <div class="page-header">
    <h1>กรอกคะแนน</h1>
    <Button
      variant="default"
      disabled={saving || busy}
      onclick={() => {
        if (allowLeave()) sheet = null
      }}>กลับรายวิชา</Button
    >
  </div>
  {#key `${sheet.id}/${sheet.updatedAt}`}<ScoreEditor
      {sheet}
      {canEdit}
      bind:saving
      onsaved={saved}
    />{/key}
{:else}
  <div class="page-header">
    <div>
      <h1>คะแนนและผลการเรียน</h1>
      <p class="muted">
        ใบคะแนนใช้รายชื่อวันอ้างอิงเดียวกัน · สรุปผลเมื่อคะแนนครบและน้ำหนักรวม 100%
      </p>
    </div>
  </div>
  <div class="stack">
    <div class="course-picker">
      <label for="grades-course">รายวิชา</label><AcademicPicker
        id="grades-course"
        label="รายวิชา"
        kind="course"
        includeInactive
        value={courseId}
        disabled={busy}
        onchange={(id) => {
          courseId = id
          void load()
        }}
      />
    </div>
    {#if book}
      <div class="row">
        <Badge
          label={finalized ? 'สรุปผลแล้ว' : 'ยังไม่สรุปผล'}
          tone={finalized ? 'success' : 'neutral'}
        />{#if canEdit && !finalized}<Button variant="default" disabled={busy} onclick={showPreview}
            >ตรวจสอบก่อนสรุปผล</Button
          >{/if}
      </div>
      {#if canEdit && !finalized}<label class="date-control"
          >วันอ้างอิงรายชื่อ<input
            class="control"
            type="date"
            bind:value={rosterDate}
            disabled={busy || activeSheets.length > 0}
          /></label
        >{/if}
      <DataTable
        caption="รายการใบคะแนน"
        columns={['รายการประเมิน', 'คะแนนเต็ม', 'น้ำหนัก (%)', 'ใบคะแนน']}
        rows={book.assessments}
        >{#snippet row(item)}{@const existing = activeSheets.find(
            (row) => row.assessmentId === item.id,
          )}<td
            >{item.name}{#if !item.active}
              <span class="muted">(ปิดใช้งาน)</span>{/if}</td
          ><td class="mono">{item.maxScore}</td><td class="mono">{item.weight}</td><td
            >{#if existing}<Button
                variant="invisible"
                disabled={busy}
                aria-label={`เปิดใบคะแนน ${item.name}`}
                onclick={() => openSheet(existing.id)}>เปิดใบคะแนน</Button
              >{:else if item.active && canEdit && !finalized}<Button
                variant="default"
                disabled={busy || !rosterDate}
                aria-label={`สร้างใบคะแนน ${item.name}`}
                onclick={() => create(item.id)}>สร้างใบคะแนน</Button
              >{:else}ยังไม่มีใบคะแนน{/if}</td
          >{/snippet}</DataTable
      >
      {#if preview && snapshot}<p class="muted">
          ตัวอย่างผลการเรียนยังไม่ถูกบันทึก · ร้อยละปัดครึ่งขึ้น 2 ตำแหน่งก่อนคำนวณคะแนนรายวิชา
        </p>
        <div><Button disabled={busy} onclick={finalize}>ยืนยันสรุปผลการเรียน</Button></div>{/if}
      {#if snapshot}<h2>ผลการเรียน ณ {snapshot.rosterDate}</h2>
        {#if viewedRevisionId}<p class="muted">
            ฉบับที่ {book.revisions.findIndex((row) => row.id === viewedRevisionId) + 1} · {book.revisions.find(
              (row) => row.id === viewedRevisionId,
            )?.reopenedAt
              ? 'ฉบับก่อนเปิดแก้ไข ไม่ใช่ผลปัจจุบัน'
              : 'ฉบับปัจจุบัน'}
          </p>{/if}
        <p>{snapshot.label}</p>
        <DataTable
          caption="ผลการเรียน"
          columns={['รหัส', 'ชื่อ', 'ร้อยละ', 'คะแนนรายวิชา', 'เกรด', 'ค่าระดับ']}
          rows={snapshot.results
            .slice((page - 1) * 25, page * 25)
            .map((row) => ({ ...row, id: row.studentId }))}
          >{#snippet row(item)}<td class="mono">{item.studentCode}</td><td>{item.studentName}</td
            ><td class="mono">{item.percentage}</td><td class="mono">{item.coursePoints}</td><td
              >{item.grade}</td
            ><td class="mono">{item.gradePoint}</td>{/snippet}</DataTable
        ><Pagination
          {page}
          total={snapshot.results.length}
          pageSize={25}
          onchange={(target) => (page = target)}
        />{/if}
      {#if book.revisions.length}<h2>ประวัติการสรุปผล</h2>
        <DataTable
          caption="ประวัติผลการเรียน"
          columns={['ฉบับ', 'วันที่สรุป (UTC)', 'สถานะ', 'เหตุผลเปิดแก้ไข', 'ดูผล']}
          rows={book.revisions.map((row, index) => ({ ...row, number: index + 1 }))}
          >{#snippet row(item)}<td>{item.number}</td><td class="mono">{item.createdAt}</td><td
              >{item.reopenedAt ? 'เปิดแก้ไขแล้ว' : 'ฉบับปัจจุบัน'}</td
            ><td>{item.reason || '—'}</td><td
              ><Button
                variant="invisible"
                disabled={busy}
                aria-pressed={viewedRevisionId === item.id}
                onclick={() => viewRevision(item.id)}>ดูผลฉบับนี้</Button
              ></td
            >{/snippet}</DataTable
        >{/if}
      {#if finalized && canEdit}<label
          >เหตุผลเปิดแก้ไขผลการเรียน<input
            class="control"
            maxlength="1000"
            bind:value={reason}
            disabled={busy}
          /></label
        >
        <div>
          <Button variant="default" disabled={busy || !reason.trim()} onclick={reopen}
            >เปิดแก้ไขผลการเรียน</Button
          >
        </div>{/if}
      {#if book.sheets.some((row) => row.cancelled)}<details>
          <summary>ใบคะแนนที่ยกเลิก</summary
          >{#each book.sheets.filter((row) => row.cancelled) as old (old.id)}<p>
              {old.assessmentName} · {old.rosterDate} · {old.reason}
              <Button variant="invisible" disabled={busy} onclick={() => openSheet(old.id)}
                >ดูใบคะแนนเดิม</Button
              >
            </p>{/each}
        </details>{/if}
    {:else if !busy}<p class="muted">เลือกรายวิชาเพื่อกรอกคะแนนหรือดูผลการเรียน</p>{/if}
  </div>
{/if}
{#if busy}<p role="status" class="muted">กำลังทำรายการ…</p>{/if}{#if error}<p
    role="alert"
    class="error"
  >
    {error}
  </p>{/if}

<style>
  .course-picker {
    max-width: 640px;
    display: grid;
    gap: 6px;
  }
  .date-control {
    max-width: 260px;
    display: grid;
    gap: 6px;
  }
</style>
