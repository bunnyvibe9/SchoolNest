<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { AcademicKind, AcademicItem } from '../../shared/schemas/academic'
  import { academicTitles, academicLabel, academicCode, academicNote } from './academic-fields'
  import MonoButton from '../components/mono/MonoButton.svelte'
  import MonoTable from '../components/mono/MonoTable.svelte'
  import MonoPagination from '../components/mono/MonoPagination.svelte'
  import MonoModal from '../components/mono/MonoModal.svelte'
  import MonoToast from '../components/mono/MonoToast.svelte'
  import MonoBadge from '../components/mono/MonoBadge.svelte'
  import MonoSearchInput from '../components/mono/MonoSearchInput.svelte'
  import AcademicEditor from '../components/shared/AcademicEditor.svelte'
  import AcademicPicker from '../components/shared/AcademicPicker.svelte'
  import { unwrap, message } from '../utils/result'
  import { allowLeave, dirty } from '../stores/navigation'
  let {
    academicKind = 'year',
    teachersOnly = false,
    canEdit = false,
    onchange,
  }: {
    academicKind?: AcademicKind
    teachersOnly?: boolean
    canEdit?: boolean
    onchange: () => Promise<void>
  } = $props()
  const title = $derived(teachersOnly ? 'ครู' : academicTitles[academicKind])
  let rows = $state<AcademicItem[]>([]),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    parentId = $state(''),
    active = $state('all'),
    loading = $state(false),
    saving = $state(false),
    open = $state(false),
    selected = $state<AcademicItem | null>(null),
    error = $state(''),
    toast = $state('')
  let request = 0
  async function load(target = 1) {
    const current = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.academics[academicKind].findAll({
          page: target,
          pageSize: 25,
          search,
          active: active === 'all' ? undefined : active === 'true',
          teachersOnly,
          parentId: parentId || undefined,
        }),
      )
      if (request !== current) return
      rows = result.items
      total = result.total
      page = result.page
    } catch (cause) {
      if (request === current) error = message(cause)
    } finally {
      if (request === current) loading = false
    }
  }
  async function edit(id: string) {
    error = ''
    try {
      selected = unwrap(await window.school.academics[academicKind].findById(id))
      open = true
    } catch (cause) {
      error = message(cause)
    }
  }
  async function saved() {
    open = false
    toast = 'บันทึกข้อมูลแล้ว'
    await load(page)
    await onchange()
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    request++
    dirty.set(false)
  })
</script>

<div class="page-header">
  <div>
    <p class="mono muted">ACADEMICS / {academicKind.toUpperCase()}</p>
    <h1>{title} <span class="mono muted">{total}</span></h1>
  </div>
  {#if canEdit}<MonoButton
      onclick={() => {
        selected = null
        open = true
      }}>เพิ่ม{title}</MonoButton
    >{/if}
</div>
<div class="stack">
  {#if ['semester', 'classroom', 'course'].includes(academicKind)}
    <div class="parent-filter">
      <label for="academic-parent"
        >กรองตาม{academicKind === 'course' ? 'ภาคเรียน' : 'ปีการศึกษา'}</label
      ><AcademicPicker
        id="academic-parent"
        label={academicKind === 'course' ? 'กรองภาคเรียน' : 'กรองปีการศึกษา'}
        kind={academicKind === 'course' ? 'semester' : 'year'}
        value={parentId}
        includeInactive
        onchange={(id) => {
          parentId = id
          void load()
        }}
      />
    </div>
  {/if}
  <form
    class="row"
    onsubmit={(event) => {
      event.preventDefault()
      void load()
    }}
  >
    <MonoSearchInput bind:value={search} placeholder="ค้นหาชื่อหรือรหัส…" /><select
      class="control status-filter"
      aria-label="สถานะรายการ"
      bind:value={active}
      ><option value="all">ทุกสถานะ</option><option value="true">เปิดใช้งาน</option><option
        value="false">ปิดใช้งาน</option
      ></select
    ><MonoButton type="submit" variant="secondary" disabled={loading}>ค้นหา</MonoButton>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}<MonoTable
    caption={title}
    columns={['รหัส', 'ชื่อ', 'รายละเอียด', 'สถานะ', 'จัดการ']}
    {rows}
    {loading}
    >{#snippet row(item)}<td class="mono">{academicCode(item)}</td><td>{academicLabel(item)}</td><td
        class="muted">{academicNote(item)}</td
      ><td><MonoBadge label={item.data.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'} /></td><td
        >{#if canEdit}<MonoButton variant="ghost" onclick={() => edit(item.id)}>แก้ไข</MonoButton
          >{:else}<span class="muted">อ่านอย่างเดียว</span>{/if}</td
      >{/snippet}</MonoTable
  ><MonoPagination
    {page}
    pageSize={25}
    {total}
    onchange={(page) => {
      void load(page)
    }}
  />
</div>
<MonoModal
  bind:open
  title={`${selected ? 'แก้ไข' : 'เพิ่ม'}${title}`}
  beforeClose={() => !saving && allowLeave()}
  >{#if open}<AcademicEditor
      kind={academicKind}
      existing={selected}
      {teachersOnly}
      bind:saving
      onsaved={saved}
    />{/if}</MonoModal
><MonoToast message={toast} onclose={() => (toast = '')} />

<style>
  .parent-filter {
    max-width: 460px;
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
