<script lang="ts">
  import { onDestroy } from 'svelte'
  import type { AssessmentItem } from '../../shared/schemas/assessment'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Badge from '../components/ui/Badge.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import SearchInput from '../components/ui/SearchInput.svelte'
  import Toast from '../components/ui/Toast.svelte'
  import AcademicPicker from '../components/shared/AcademicPicker.svelte'
  import AssessmentEditor from '../components/shared/AssessmentEditor.svelte'
  import { unwrap, message } from '../utils/result'
  import { allowLeave, dirty } from '../stores/navigation'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<AssessmentItem[]>([]),
    courseId = $state(''),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    active = $state('all'),
    activeWeight = $state('0.00'),
    loading = $state(false),
    saving = $state(false),
    open = $state(false),
    selected = $state<AssessmentItem | null>(null),
    error = $state(''),
    toast = $state('')
  let request = 0,
    alive = true
  async function load(target = 1) {
    const current = ++request
    error = ''
    if (!courseId) {
      rows = []
      total = 0
      activeWeight = '0.00'
      loading = false
      return
    }
    loading = true
    try {
      const result = unwrap(
        await window.school.assessments.findAll({
          courseId,
          page: target,
          pageSize: 25,
          search,
          active: active === 'all' ? undefined : active === 'true',
        }),
      )
      if (alive && current === request) {
        rows = result.items
        total = result.total
        activeWeight = result.activeWeight
        page = target
      }
    } catch (cause) {
      if (alive && current === request) {
        rows = []
        total = 0
        activeWeight = '0.00'
        error = message(cause)
      }
    } finally {
      if (alive && current === request) loading = false
    }
  }
  async function edit(id: string) {
    const course = courseId
    try {
      const result = unwrap(await window.school.assessments.findById(id))
      if (alive && course === courseId) {
        selected = result
        open = true
      }
    } catch (cause) {
      if (alive) error = message(cause)
    }
  }
  async function saved() {
    open = false
    toast = 'บันทึกรายการประเมินแล้ว'
    await load(page)
  }
  onDestroy(() => {
    alive = false
    request++
    dirty.set(false)
  })
</script>

<div class="page-header">
  <div>
    <h1>รายการประเมิน <span class="muted">{total}</span></h1>
    <p class="muted">
      กำหนดคะแนนเต็มและน้ำหนักรายวิชา · กรอกคะแนนและสรุปผลได้ในเมนูคะแนนและผลการเรียน
    </p>
  </div>
  {#if canEdit}<Button
      disabled={!courseId || loading}
      onclick={() => {
        selected = null
        open = true
      }}>เพิ่มรายการประเมิน</Button
    >{/if}
</div>
<div class="stack">
  <div class="course-filter">
    <label for="assessment-course">รายวิชา</label><AcademicPicker
      id="assessment-course"
      label="รายวิชา"
      kind="course"
      includeInactive
      value={courseId}
      onchange={(id) => {
        courseId = id
        search = ''
        page = 1
        void load()
      }}
    />
  </div>
  {#if courseId}<div class="row">
      <Badge
        label={`น้ำหนักรวม ${activeWeight} / 100%`}
        tone={activeWeight === '100.00' ? 'success' : 'attention'}
      /><span class="muted">รวมทุกรายการที่เปิดใช้งาน ไม่ขึ้นกับตัวกรองด้านล่าง</span>
    </div>
    <form
      class="row"
      onsubmit={(e) => {
        e.preventDefault()
        void load()
      }}
    >
      <SearchInput bind:value={search} placeholder="ค้นหารายการประเมิน…" /><select
        class="control status-filter"
        aria-label="สถานะรายการประเมิน"
        bind:value={active}
        ><option value="all">ทุกสถานะ</option><option value="true">เปิดใช้งาน</option><option
          value="false">ปิดใช้งาน</option
        ></select
      ><Button type="submit" variant="default" disabled={loading}>ค้นหา</Button>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <DataTable
      caption="รายการประเมิน"
      columns={['ลำดับ', 'ชื่อรายการ', 'คะแนนเต็ม', 'น้ำหนัก (%)', 'สถานะ', 'จัดการ']}
      {rows}
      {loading}
      >{#snippet row(item)}<td class="mono">{item.sortOrder}</td><td>{item.name}</td><td
          class="mono">{item.maxScore}</td
        ><td class="mono">{item.weight}</td><td
          ><Badge
            label={item.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
            tone={item.active ? 'success' : 'neutral'}
          /></td
        ><td
          >{#if canEdit}<Button
              variant="invisible"
              aria-label={`แก้ไข ${item.name}`}
              onclick={() => edit(item.id)}>แก้ไข</Button
            >{:else}<span class="muted">อ่านอย่างเดียว</span>{/if}</td
        >{/snippet}</DataTable
    >
    <Pagination {page} {total} pageSize={25} onchange={(target) => void load(target)} />
  {:else}<p class="muted">เลือกรายวิชาเพื่อดูและจัดการรายการประเมิน</p>{/if}
</div>
<Dialog
  bind:open
  title={selected ? 'แก้ไขรายการประเมิน' : 'เพิ่มรายการประเมิน'}
  beforeClose={() => !saving && allowLeave()}
  >{#if open}<AssessmentEditor
      {courseId}
      existing={selected}
      bind:saving
      onsaved={saved}
    />{/if}</Dialog
><Toast message={toast} onclose={() => (toast = '')} />

<style>
  .course-filter {
    max-width: 640px;
    display: grid;
    gap: 6px;
  }
  .status-filter {
    max-width: 160px;
  }
  form.row :global(button) {
    flex-shrink: 0;
  }
</style>
