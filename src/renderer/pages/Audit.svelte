<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { AuditEntry } from '../../shared/schemas/audit'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import { unwrap, message } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<AuditEntry[]>([]),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    action = $state(''),
    from = $state(''),
    to = $state(''),
    actor = $state<'all' | 'user' | 'system'>('all'),
    busy = $state(false),
    error = $state(''),
    alive = true
  let applied = {
    search: '',
    action: '',
    from: undefined as string | undefined,
    to: undefined as string | undefined,
    actor: 'all' as 'all' | 'user' | 'system',
  }
  async function load(next = 1, apply = false) {
    if (busy || !canEdit) return
    busy = true
    error = ''
    if (apply) applied = { search, action, from: from || undefined, to: to || undefined, actor }
    try {
      const result = unwrap(
        await window.school.audit.list({ ...applied, page: next, pageSize: 25 }),
      )
      if (alive) {
        rows = result.items
        total = result.total
        page = result.page
      }
    } catch (cause) {
      if (alive) {
        error = message(cause)
        rows = []
        total = 0
        page = 1
      }
    } finally {
      if (alive) busy = false
    }
  }
  function submit(event: SubmitEvent) {
    event.preventDefault()
    void load(1, true)
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    alive = false
  })
</script>

<header class="page-heading">
  <h1>ประวัติการเปลี่ยนแปลง</h1>
  <p class="muted">ข้อมูลสรุปเหตุการณ์ของโรงเรียน รวมรายการที่ปิดใช้งานแล้ว</p>
</header>
<p class="guidance">
  แสดงเฉพาะเวลา บัญชี การกระทำ และรหัสรายการ ไม่แสดงข้อมูลก่อน/หลังที่อาจมีข้อมูลส่วนบุคคล รหัสผ่าน
  หรือข้อมูลความปลอดภัย บัญชีผู้ใช้เป็นชื่อปัจจุบัน ไม่ใช่ชื่อ ณ วันเกิดเหตุการณ์
</p>
<p class="muted guidance">
  รายการ request/prepared เป็นการบันทึกคำขอ ไม่ใช่หลักฐานว่าไฟล์ถูกเขียนหรือกู้คืนสำเร็จ
  ประวัติเก่าที่ระบุโรงเรียนไม่ได้จะไม่แสดง
</p>
{#if error}<p role="alert" class="error">{error}</p>{/if}
{#if !canEdit}<p>ต้องมีสิทธิ์ดูประวัติระดับโรงเรียน</p>{:else}
  <form class="filters" onsubmit={submit}>
    <label
      >ค้นหาข้อมูลสรุป<input
        class="control"
        bind:value={search}
        maxlength="100"
        placeholder="บัญชี การกระทำ ประเภท หรือรหัสรายการ"
      /></label
    >
    <label
      >การกระทำ (ตรงตัว)<input
        class="control"
        bind:value={action}
        maxlength="80"
        placeholder="เช่น student.create"
      /></label
    >
    <label
      >ผู้ดำเนินการ<select class="control" bind:value={actor}
        ><option value="all">ทั้งหมด</option><option value="user">บัญชีผู้ใช้</option><option
          value="system">ระบบ</option
        ></select
      ></label
    >
    <label>ตั้งแต่วันที่ (เวลาไทย)<input class="control" type="date" bind:value={from} /></label>
    <label
      >ถึงวันที่ (เวลาไทย)<input
        class="control"
        type="date"
        bind:value={to}
        min={from || undefined}
      /></label
    >
    <Button type="submit" loading={busy}>ค้นหาประวัติ</Button>
  </form>
  <p class="muted">
    กดค้นหาเพื่อใช้ตัวกรอง · แสดงใหม่ที่สุดก่อน · ค้นหาเฉพาะข้อมูลสรุป ไม่ค้นข้อมูลก่อน/หลัง
  </p>
  <DataTable
    caption="เหตุการณ์ที่บันทึกไว้"
    columns={['เวลาไทย', 'บัญชีผู้ใช้', 'การกระทำ', 'ประเภทรายการ', 'รหัสรายการ']}
    {rows}
    loading={busy}
  >
    {#snippet row(entry)}
      <td class="date"
        >{new Date(entry.createdAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}</td
      >
      <td>{entry.userId === null ? 'ระบบ' : (entry.username ?? 'บัญชีเดิม')}</td>
      <td class="code">{entry.action}</td><td class="code">{entry.entityType}</td><td class="code"
        >{entry.entityId}</td
      >
    {/snippet}
  </DataTable>
  <Pagination
    {page}
    pageSize={25}
    {total}
    onchange={(next) => {
      void load(next)
    }}
  />
{/if}

<style>
  .guidance {
    max-width: 900px;
    margin-bottom: 12px;
  }
  .filters {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    align-items: end;
    margin: 16px 0;
  }
  label {
    display: grid;
    gap: 6px;
  }
  .date {
    white-space: nowrap;
  }
  .code {
    font-family: var(--font-mono);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
</style>
