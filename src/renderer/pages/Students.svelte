<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type {
    StudentSummary,
    GuardianDetails,
    StudentDetails,
    EnrollmentDetails,
  } from '../../shared/schemas/student'
  import type { Page } from '../../shared/schemas/user'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Badge from '../components/ui/Badge.svelte'
  import Tabs from '../components/ui/Tabs.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import SearchInput from '../components/ui/SearchInput.svelte'
  import StudentGrades from '../components/shared/StudentGrades.svelte'
  import StudentAttendance from '../components/shared/StudentAttendance.svelte'
  import StudentBilling from '../components/shared/StudentBilling.svelte'
  import StudentEditor from '../components/shared/StudentEditor.svelte'
  import GuardianEditor from '../components/shared/GuardianEditor.svelte'
  let guardianOpen = $state(false),
    editingGuardian = $state<GuardianDetails | null>(null)
  async function guardianSaved() {
    guardianOpen = false
    if (selected) await detail(selected.id)
  }
  import EnrollmentEditor from '../components/shared/EnrollmentEditor.svelte'
  import { allowLeave, dirty } from '../stores/navigation'
  import { unwrap, message } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let result = $state<Page<StudentSummary>>({ items: [], total: 0, page: 1, pageSize: 25 }),
    selected = $state<StudentDetails | null>(null),
    editing = $state<StudentDetails | null>(null),
    editor = $state(false),
    saving = $state(false),
    loading = $state(false),
    error = $state(''),
    search = $state(''),
    active = $state('all'),
    tab = $state('overview'),
    canReadGrades = $state(false),
    canReadAttendance = $state(false),
    canReadBilling = $state(false),
    canCreate = $state(false),
    canArchive = $state(false),
    enrollmentOpen = $state(false),
    currentEnrollment = $state<EnrollmentDetails | null>(null),
    enrollmentMode = $state<
      'create' | 'transfer' | 'end' | 'reopen' | 'correct-transfer' | 'cancel-transfer'
    >('create')
  let request = 0,
    detailRequest = 0,
    alive = true
  const tabs = $derived([
    { value: 'overview', label: 'ภาพรวม', panelId: 'student-overview' },
    { value: 'guardians', label: 'ผู้ปกครอง', panelId: 'student-guardians' },
    { value: 'enrollment', label: 'การลงทะเบียน', panelId: 'student-enrollment' },
    ...(canReadAttendance
      ? [{ value: 'attendance', label: 'การเข้าเรียน', panelId: 'student-attendance' }]
      : []),
    ...(canReadGrades ? [{ value: 'grades', label: 'ผลการเรียน', panelId: 'student-grades' }] : []),
    ...(canReadBilling ? [{ value: 'billing', label: 'การเงิน', panelId: 'student-billing' }] : []),
  ])
  const statuses = {
    studying: 'กำลังศึกษา',
    graduated: 'จบการศึกษา',
    transferred: 'ย้ายออก',
    withdrawn: 'ลาออก',
    suspended: 'พักการเรียน',
  }
  async function load(page = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const data = unwrap(
        await window.school.students.findAll({
          page,
          pageSize: 25,
          search,
          active: active === 'all' ? undefined : active === 'true',
        }),
      )
      if (alive && version === request) result = data
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) loading = false
    }
  }
  async function detail(id: string) {
    const version = ++detailRequest
    error = ''
    try {
      const result = unwrap(await window.school.students.findById(id))
      if (alive && version === detailRequest) selected = result
    } catch (cause) {
      if (alive && version === detailRequest) error = message(cause)
    }
  }
  async function studentSaved(student: StudentDetails) {
    detailRequest++
    editor = false
    selected = student
    await load(result.page)
  }
  async function enrollmentSaved() {
    enrollmentOpen = false
    if (selected) await detail(selected.id)
    await load(result.page)
  }
  function closeEditor() {
    if (!saving && allowLeave()) {
      editor = false
      guardianOpen = false
      enrollmentOpen = false
      dirty.set(false)
    }
  }
  function enrollmentAction(
    mode: 'create' | 'transfer' | 'end' | 'reopen' | 'correct-transfer' | 'cancel-transfer',
    existing: EnrollmentDetails | null = null,
  ) {
    enrollmentMode = mode
    currentEnrollment = existing
    enrollmentOpen = true
  }
  onMount(() => {
    void load()
    void window.school.auth.current().then((reply) => {
      if (alive && reply.success) {
        canReadGrades = !!reply.data?.permissions.includes('grade.read')
        canReadAttendance = !!reply.data?.permissions.includes('attendance.read')
        canReadBilling = !!reply.data?.permissions.includes('billing.read')
        canCreate = !!reply.data?.permissions.includes('student.create')
        canArchive = !!reply.data?.permissions.includes('student.delete')
      }
    })
  })
  onDestroy(() => {
    alive = false
    detailRequest++
    request++
    dirty.set(false)
  })
</script>

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if selected}
  <div class="page-header">
    <div>
      <Button
        variant="invisible"
        onclick={() => {
          detailRequest++
          selected = null
          tab = 'overview'
        }}>นักเรียน</Button
      > / <span class="mono">{selected.data.studentCode}</span>
      <h1>{selected.data.prefix}{selected.data.firstName} {selected.data.lastName}</h1>
      <span class="muted">{selected.classroomName ?? 'ยังไม่มีห้องเรียนปัจจุบัน'} · </span><Badge
        label={selected.data.active ? statuses[selected.data.status] : 'เก็บเข้าประวัติ'}
        tone={selected.data.active ? 'success' : 'neutral'}
      />
    </div>
    {#if canEdit}<Button
        variant="default"
        onclick={() => {
          editing = selected
          editor = true
        }}>แก้ไขนักเรียน</Button
      >{/if}
  </div>
  <Tabs label="ข้อมูลนักเรียน" bind:value={tab} {tabs} />
  {#each tabs.map((t) => t.value).filter((value) => value !== tab) as inactive (inactive)}<div
      hidden
      role="tabpanel"
      id={`student-${inactive}`}
      aria-labelledby={`student-${inactive}-tab`}
    ></div>{/each}
  <div
    class="detail-section"
    role="tabpanel"
    id={`student-${tab}`}
    aria-labelledby={`student-${tab}-tab`}
    tabindex="0"
  >
    {#if tab === 'overview'}<h2>ข้อมูลนักเรียน</h2>
      <dl class="info-grid">
        <dt>รหัสนักเรียน</dt>
        <dd class="mono">{selected.data.studentCode}</dd>
        <dt>ชื่อภาษาอังกฤษ</dt>
        <dd>{selected.data.firstNameEn} {selected.data.lastNameEn}</dd>
        <dt>ชื่อเล่น</dt>
        <dd>{selected.data.nickname || '—'}</dd>
        <dt>วันเกิด</dt>
        <dd>{selected.data.birthDate || '—'}</dd>
        <dt>เลขประจำตัวประชาชน</dt>
        <dd class="mono">{selected.data.nationalId || '—'}</dd>
        <dt>เพศ</dt>
        <dd>{{ male: 'ชาย', female: 'หญิง', unspecified: 'ไม่ระบุ' }[selected.data.gender]}</dd>
        <dt>วันรับเข้า</dt>
        <dd>{selected.data.admissionDate || '—'}</dd>
        <dt>โทรศัพท์</dt>
        <dd>{selected.data.phone || '—'}</dd>
        <dt>อีเมล</dt>
        <dd>{selected.data.email || '—'}</dd>
        <dt>ที่อยู่</dt>
        <dd>{selected.data.address || '—'}</dd>
        <dt>การแสดงรายการ</dt>
        <dd>{selected.data.active ? 'เปิดใช้งาน' : 'เก็บเข้าประวัติ'}</dd>
      </dl>
    {:else if tab === 'guardians'}<DataTable
        caption="ผู้ปกครองของนักเรียน"
        columns={['ชื่อ', 'ความสัมพันธ์', 'โทรศัพท์', 'อีเมล', 'ผู้ติดต่อหลัก', 'จัดการ']}
        rows={selected.guardians}
        >{#snippet row(g)}<td>{g.firstName} {g.lastName}</td><td>{g.relationship}</td><td
            >{g.phone || '—'}</td
          ><td>{g.email || '—'}</td><td>{g.isPrimary ? 'ใช่' : '—'}</td><td
            >{#if canEdit}<Button
                variant="invisible"
                onclick={() => {
                  editingGuardian = g
                  guardianOpen = true
                }}>แก้ไขผู้ปกครอง</Button
              >{:else}—{/if}</td
          >{/snippet}</DataTable
      >
      <p class="muted">
        ผู้ปกครองหนึ่งคนเชื่อมโยงกับนักเรียนหลายคนได้ การนำออกไม่ลบประวัติผู้ปกครอง
      </p>
    {:else if tab === 'attendance' && canReadAttendance}{#key selected.id}<StudentAttendance
          studentId={selected.id}
        />{/key}
    {:else if tab === 'grades' && canReadGrades}{#key selected.id}<StudentGrades
          studentId={selected.id}
        />{/key}
    {:else if tab === 'billing' && canReadBilling}{#key selected.id}<StudentBilling
          studentId={selected.id}
        />{/key}
    {:else if tab === 'enrollment'}<div class="row between">
        <h2>ประวัติการลงทะเบียน</h2>
        {#if canEdit}<Button
            disabled={!selected.data.active || selected.data.status !== 'studying'}
            onclick={() => enrollmentAction('create')}>ลงทะเบียนเรียน</Button
          >{/if}
      </div>
      {#each selected.enrollments as e (e.id)}<section class="enrollment stack">
          <div class="row between">
            <h3>ปีการศึกษา {e.yearName}</h3>
            <div class="row">
              <Badge
                label={{
                  active: 'ลงทะเบียนอยู่',
                  completed: 'จบปีการศึกษา',
                  withdrawn: 'ถอนการลงทะเบียน',
                }[e.status]}
                tone={e.status === 'active' ? 'success' : 'neutral'}
              />{#if canEdit && e.history.length > 1}<Button
                  variant="default"
                  onclick={() => enrollmentAction('correct-transfer', e)}
                  >แก้ไขประวัติการย้าย</Button
                ><Button variant="danger" onclick={() => enrollmentAction('cancel-transfer', e)}
                  >ยกเลิกการย้าย</Button
                >{/if}{#if canEdit && e.status === 'active'}<Button
                  variant="default"
                  onclick={() => enrollmentAction('transfer', e)}>ย้ายห้องเรียน</Button
                ><Button variant="danger" onclick={() => enrollmentAction('end', e)}
                  >สิ้นสุดการลงทะเบียน</Button
                >{:else if canEdit}<Button
                  variant="default"
                  onclick={() => enrollmentAction('reopen', e)}>เปิดการลงทะเบียนอีกครั้ง</Button
                >{/if}
            </div>
          </div>
          <DataTable
            caption={`ห้องเรียนปี ${e.yearName}`}
            columns={['ห้องเรียน', 'เริ่มวันที่', 'สิ้นสุดตั้งแต่', 'เหตุผล']}
            rows={e.history}
            >{#snippet row(h)}<td>{h.classroomName}</td><td>{h.startDate}</td><td
                >{h.endDate || 'สิ้นปีการศึกษา'}</td
              ><td>{h.reason}</td>{/snippet}</DataTable
          >{#if e.cancelledHistory.length}<h4>รายการย้ายที่ยกเลิก</h4>
            <DataTable
              caption={`รายการย้ายที่ยกเลิกปี ${e.yearName}`}
              columns={['ห้องเดิมในรายการ', 'ช่วงเดิม', 'เหตุผลเดิม / เหตุผลยกเลิก']}
              rows={e.cancelledHistory}
              >{#snippet row(h)}<td>{h.classroomName}</td><td
                  >{h.startDate} – {h.endDate ?? 'สิ้นปีการศึกษา'}</td
                ><td class="history-note"
                  >{h.reason}<br />{h.cancellationReason}<br /><span class="muted"
                    >{h.cancelledAt} (UTC)</span
                  ></td
                >{/snippet}</DataTable
            >{/if}{#if e.reason}<p class="muted">
              {e.status === 'active' ? 'เหตุผลเปิดอีกครั้ง' : 'เหตุผลสิ้นสุด'}: {e.reason}
            </p>{/if}
        </section>{:else}<p class="muted">ยังไม่มีการลงทะเบียนเรียน</p>{/each}
    {/if}
  </div>
{:else}
  <div class="page-header">
    <div>
      <h1>นักเรียน <span class="muted">{result.total}</span></h1>
      <p class="muted">ข้อมูลนักเรียน ผู้ปกครอง และประวัติห้องเรียน</p>
    </div>
    {#if canCreate}<Button
        onclick={() => {
          editing = null
          editor = true
        }}>เพิ่มนักเรียน</Button
      >{/if}
  </div>
  <div class="stack">
    <form
      class="row"
      onsubmit={(e) => {
        e.preventDefault()
        void load()
      }}
    >
      <SearchInput bind:value={search} placeholder="ค้นหารหัส ชื่อ นามสกุล หรือชื่อเล่น…" /><select
        class="control status"
        aria-label="สถานะรายการนักเรียน"
        bind:value={active}
        ><option value="all">ทุกสถานะ</option><option value="true">เปิดใช้งาน</option><option
          value="false">เก็บเข้าประวัติ</option
        ></select
      ><Button variant="default" type="submit">ค้นหา</Button>
    </form>
    <DataTable
      caption="นักเรียน"
      columns={['รหัสนักเรียน', 'ชื่อ', 'ห้องเรียนปัจจุบัน', 'สถานะ', 'รายละเอียด']}
      rows={result.items}
      {loading}
      >{#snippet row(student)}<td class="mono">{student.studentCode}</td><td
          >{student.firstName} {student.lastName}</td
        ><td>{student.classroomName || '—'}</td><td
          ><Badge
            label={student.active ? statuses[student.status] : 'เก็บเข้าประวัติ'}
            tone={student.active ? 'success' : 'neutral'}
          /></td
        ><td><Button variant="invisible" onclick={() => detail(student.id)}>ดูข้อมูล</Button></td
        >{/snippet}</DataTable
    >
    <Pagination
      page={result.page}
      pageSize={25}
      total={result.total}
      onchange={(page) => {
        void load(page)
      }}
    />
  </div>
{/if}
<Dialog
  bind:open={editor}
  title={editing ? 'แก้ไขนักเรียน' : 'เพิ่มนักเรียน'}
  beforeClose={() => !saving && allowLeave()}
  >{#if editor}<StudentEditor
      existing={editing}
      {canArchive}
      bind:saving
      onsaved={studentSaved}
      oncancel={closeEditor}
    />{/if}</Dialog
>
<Dialog
  bind:open={enrollmentOpen}
  title={enrollmentMode === 'create'
    ? 'ลงทะเบียนเรียน'
    : enrollmentMode === 'transfer'
      ? 'ย้ายห้องเรียน'
      : enrollmentMode === 'reopen'
        ? 'เปิดการลงทะเบียนอีกครั้ง'
        : enrollmentMode === 'correct-transfer'
          ? 'แก้ไขประวัติการย้าย'
          : enrollmentMode === 'cancel-transfer'
            ? 'ยกเลิกการย้าย'
            : 'สิ้นสุดการลงทะเบียน'}
  beforeClose={() => !saving && allowLeave()}
  >{#if enrollmentOpen && selected}<EnrollmentEditor
      studentId={selected.id}
      existing={currentEnrollment}
      mode={enrollmentMode}
      bind:saving
      onsaved={enrollmentSaved}
      oncancel={closeEditor}
    />{/if}</Dialog
>

<Dialog bind:open={guardianOpen} title="แก้ไขผู้ปกครอง" beforeClose={() => !saving && allowLeave()}
  >{#if guardianOpen && editingGuardian}<GuardianEditor
      existing={editingGuardian}
      bind:saving
      onsaved={guardianSaved}
      oncancel={closeEditor}
    />{/if}</Dialog
>

<style>
  .history-note {
    white-space: normal;
    overflow-wrap: anywhere;
    max-width: 400px;
  }
  .status {
    max-width: 180px;
  }
  .detail-section {
    padding-top: 20px;
    display: grid;
    gap: 16px;
  }
  .info-grid {
    display: grid;
    grid-template-columns: 180px 1fr;
    gap: 12px;
    margin: 0;
  }
  .info-grid dt {
    color: var(--fg-muted);
  }
  .info-grid dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .enrollment {
    padding-top: 16px;
    border-top: 1px solid var(--border-default);
  }
</style>
