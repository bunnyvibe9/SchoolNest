<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { DashboardSummary } from '../../shared/types/dashboard'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import { message, unwrap } from '../utils/result'
  let { canEdit: canRead = false }: { canEdit?: boolean } = $props()
  let summary = $state<DashboardSummary | null>(null),
    busy = $state(false),
    error = $state(''),
    alive = true
  async function load() {
    if (busy) return
    busy = true
    error = ''
    summary = null
    try {
      const data = unwrap(await window.school.dashboard.summary())
      if (alive) summary = data
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    alive = false
  })
</script>

<div class="page-header">
  <div>
    <h1>ภาพรวมโรงเรียน</h1>
    <p class="muted">ข้อมูลจริงตามสิทธิ์อ่านระดับโรงเรียน</p>
  </div>
  <Button variant="default" disabled={!canRead} loading={busy} onclick={load}>โหลดภาพรวมใหม่</Button
  >
</div>
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if summary}
  <p class="muted">วันที่ {summary.date} · Asia/Bangkok · โหลดเมื่อ {summary.generatedAt} (UTC)</p>
  {#if summary.students}<section aria-labelledby="dashboard-students">
      <div class="section-heading">
        <h2 id="dashboard-students">นักเรียน</h2>
        <a href="#/students">ดูนักเรียน</a>
      </div>
      <DataTable
        caption="ภาพรวมนักเรียน"
        columns={['ทะเบียนนักเรียนที่เปิดใช้งาน', 'มีห้องเรียนในปีปัจจุบัน ณ วันนี้']}
        rows={[{ id: 'students', ...summary.students }]}
        >{#snippet row(r)}<td>{r.active}</td><td>{r.enrolled}</td>{/snippet}</DataTable
      >
    </section>{/if}
  {#if summary.attendance}<section aria-labelledby="dashboard-attendance">
      <div class="section-heading">
        <h2 id="dashboard-attendance">การเข้าเรียนวันนี้</h2>
        <a href="#/attendance">ดูการเข้าเรียน</a>
      </div>
      <p class="muted">
        คาบที่สร้างแล้ว: ร่าง {summary.attendance.draft} · บันทึกครบ {summary.attendance.saved} — นับนักเรียน
        × คาบ ไม่ใช่จำนวนนักเรียนไม่ซ้ำ และไม่รวมคาบยกเลิก
      </p>
      <DataTable
        caption="ภาพรวมการเข้าเรียนวันนี้"
        columns={['มาเรียน', 'ขาดเรียน', 'มาสาย', 'ลา', 'ยังไม่ระบุ']}
        rows={[{ id: 'attendance', ...summary.attendance }]}
        >{#snippet row(r)}<td>{r.present}</td><td>{r.absent}</td><td>{r.late}</td><td
            >{r.excused}</td
          ><td>{r.unmarked}</td>{/snippet}</DataTable
      >
    </section>{/if}
  {#if summary.grades}<section aria-labelledby="dashboard-grades">
      <div class="section-heading">
        <h2 id="dashboard-grades">ผลการเรียนภาคปัจจุบัน</h2>
        <a href="#/grades">ดูผลการเรียน</a>
      </div>
      <DataTable
        caption="ภาพรวมผลการเรียน"
        columns={['รายวิชาที่เปิดใช้งาน', 'สรุปผลแล้ว (ฉบับปัจจุบัน)', 'ยังไม่สรุปผล']}
        rows={[{ id: 'grades', ...summary.grades }]}
        >{#snippet row(r)}<td>{r.courses}</td><td>{r.finalized}</td><td>{r.pending}</td
          >{/snippet}</DataTable
      >
    </section>{/if}
  {#if summary.finance}<section aria-labelledby="dashboard-finance">
      <div class="section-heading">
        <h2 id="dashboard-finance">การเงินสะสมตามสถานะล่าสุด (บาท)</h2>
        <a href="#/finance-report">ดูรายงานและอายุลูกหนี้</a>
      </div>
      <DataTable
        caption="ภาพรวมการเงิน"
        columns={['เรียกเก็บสุทธิ', 'รับชำระจัดสรรแล้ว', 'คงค้าง']}
        rows={[{ id: 'finance', ...summary.finance }]}
        >{#snippet row(r)}<td class="money">{r.billed}</td><td class="money">{r.paid}</td><td
            class="money">{r.balance}</td
          >{/snippet}</DataTable
      >
    </section>{/if}
  {#if !summary.students && !summary.attendance && !summary.grades && !summary.finance}<p
      role="status"
    >
      คุณมีสิทธิ์เปิดภาพรวม แต่ยังไม่มีสิทธิ์อ่านข้อมูลระดับโรงเรียนในแต่ละส่วน
      กรุณาติดต่อผู้ดูแลระบบ
    </p>{/if}
{:else if busy}<p role="status">กำลังโหลดภาพรวม…</p>{/if}

<style>
  section {
    margin-top: 16px;
  }
  .section-heading {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 6px;
  }
  h2 {
    font-size: 16px;
    margin: 0;
  }
  .money {
    font-variant-numeric: tabular-nums;
    font-family: var(--font-mono, monospace);
  }
</style>
