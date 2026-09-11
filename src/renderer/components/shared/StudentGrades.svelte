<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { StudentGradeHistoryItem } from '../../../shared/schemas/scores'
  import Button from '../ui/Button.svelte'
  import DataTable from '../ui/DataTable.svelte'
  import Pagination from '../ui/Pagination.svelte'
  import { unwrap, message } from '../../utils/result'
  let { studentId }: { studentId: string } = $props()
  let rows = $state<StudentGradeHistoryItem[]>([]),
    page = $state(1),
    total = $state(0),
    search = $state(''),
    currentOnly = $state(false),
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
        await window.school.scores.studentHistory({
          studentId,
          page: target,
          pageSize: 25,
          search,
          currentOnly,
        }),
      )
      if (alive && version === request) {
        rows = result.items
        page = target
        total = result.total
      }
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) loading = false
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
  <h2>ประวัติผลการเรียน</h2>
  <p class="muted">
    เฉพาะผลที่เคยสรุปของนักเรียนคนนี้ในรายวิชาที่มีสิทธิ์เข้าถึง · ไม่รวมคะแนนที่ยังไม่สรุป ·
    ฉบับที่เปิดแก้ไขไม่ใช่ผลปัจจุบัน
  </p>
  <form
    class="filters"
    onsubmit={(e) => {
      e.preventDefault()
      void load()
    }}
  >
    <input
      class="control"
      aria-label="ค้นหาประวัติผลการเรียน"
      placeholder="ค้นหารายวิชาหรือภาคเรียน"
      bind:value={search}
    /><label class="row"
      ><input type="checkbox" bind:checked={currentOnly} />เฉพาะฉบับปัจจุบัน</label
    ><Button variant="default" type="submit" disabled={loading}>ค้นหา</Button>
  </form>
  <DataTable
    caption="ประวัติผลการเรียนของนักเรียน"
    columns={[
      'รายวิชา / ชื่อ ณ วันสรุป',
      'คะแนน (%)',
      'คะแนนรายวิชา',
      'เกรด / แต้ม',
      'สถานะ / เวลาสรุป',
    ]}
    {rows}
    {loading}
    >{#snippet row(item)}<td class="context"
        >{item.label}<br /><span class="muted"
          >{item.studentCode} · {item.studentName}<br />รายชื่อ ณ {item.rosterDate}</span
        ></td
      ><td class="mono">{item.percentage}</td><td class="mono"
        >{item.coursePoints} / {item.maxScore}</td
      ><td class="mono">{item.grade} / {item.gradePoint}</td><td class="revision"
        ><strong>{item.reopenedAt ? 'เปิดแก้ไขแล้ว' : 'ฉบับปัจจุบัน'}</strong><br />{item.createdAt} (UTC){#if item.reopenedAt}<br
          /><span class="muted">เปิดแก้ไข {item.reopenedAt} (UTC)<br />{item.reason}</span>{/if}</td
      >{/snippet}</DataTable
  >
  <Pagination
    {page}
    {total}
    pageSize={25}
    onchange={(target) => {
      if (!loading) void load(target)
    }}
  />{#if error}<p class="error" role="alert">{error}</p>{/if}<a href="#/grades"
    >ไปจัดการคะแนนและผลการเรียน</a
  >
</div>

<style>
  .filters {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .filters > .control {
    flex: 1;
    min-width: 160px;
  }
  .filters label {
    white-space: nowrap;
  }
  .context,
  .revision {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .context {
    min-width: 180px;
    max-width: 280px;
  }
  .revision {
    min-width: 180px;
    max-width: 260px;
  }
</style>
