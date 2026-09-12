<script lang="ts">
  import { onDestroy } from 'svelte'
  import type { ImportPreview, ImportRow } from '../../shared/schemas/student-import'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import { unwrap, message } from '../utils/result'
  import { dirty, allowLeave } from '../stores/navigation'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let preview = $state<ImportPreview | null>(null),
    rows = $state<ImportRow[]>([]),
    page = $state(1),
    total = $state(0),
    errorsOnly = $state(false),
    busy = $state(false),
    error = $state(''),
    notice = $state(''),
    detail = $state<ImportRow | null>(null),
    detailOpen = $state(false),
    alive = true
  async function load() {
    if (!preview) return
    const token = preview.token
    const result = unwrap(await window.school.imports.page({ token, page, errorsOnly }))
    if (alive && preview?.token === token) {
      rows = result.items
      total = result.total
    }
  }
  async function selectFile() {
    if (busy || !allowLeave()) return
    busy = true
    error = ''
    notice = ''
    preview = null
    rows = []
    try {
      const result = unwrap(await window.school.imports.open())
      if (!alive) {
        if (result) void window.school.imports.discard(result.token).catch(() => {})
        return
      }
      preview = result
      page = 1
      errorsOnly = false
      dirty.set(!!preview)
      if (preview) await load()
      else notice = 'ยกเลิกเลือกไฟล์แล้ว ไม่มีข้อมูลถูกบันทึก'
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  async function template() {
    if (busy) return
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.imports.template())
      if (alive) notice = result ? `บันทึกแม่แบบแล้ว: ${result.fileName}` : 'ยกเลิกบันทึกแม่แบบแล้ว'
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  async function changePage(next: number) {
    if (busy) return
    busy = true
    error = ''
    page = next
    try {
      await load()
    } catch (cause) {
      if (alive) {
        rows = []
        error = message(cause)
      }
    } finally {
      if (alive) busy = false
    }
  }
  async function commit() {
    if (
      busy ||
      !preview ||
      preview.invalidRows ||
      !window.confirm(
        `ยืนยันเพิ่มนักเรียนใหม่ ${preview.total} รายการ? ไม่มีการแก้ไขข้อมูลเดิมหรือสร้างการลงทะเบียน`,
      )
    )
      return
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.imports.commit(preview.token))
      if (alive) {
        preview = null
        rows = []
        dirty.set(false)
        notice = `นำเข้าสำเร็จ ${result.count} รายการ`
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  onDestroy(() => {
    alive = false
    dirty.set(false)
    if (preview) void window.school.imports.discard(preview.token).catch(() => {})
  })
</script>

<header class="page-heading">
  <h1>นำเข้านักเรียน</h1>
  <p class="muted">เลือกไฟล์ → ตรวจสอบทุกแถว → ยืนยันเพิ่มใหม่ทั้งชุด ไม่มีการแก้ไขข้อมูลเดิม</p>
</header>
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if notice}<p role="status">{notice}</p>{/if}
{#if !canEdit}<p>ต้องมีสิทธิ์นำเข้าและเพิ่มนักเรียนระดับโรงเรียน</p>{:else}
  <div class="row actions">
    <Button disabled={busy} onclick={selectFile}
      >{busy ? 'กำลังดำเนินการ…' : 'เลือกไฟล์ CSV / XLSX'}</Button
    >
    <Button variant="default" disabled={busy} onclick={template}>บันทึกแม่แบบ XLSX</Button>
  </div>
  <p class="muted guidance">
    สูงสุด 10,000 รายการ / 20 MiB ต่อไฟล์ ใช้ CSV UTF-8 หรือ XLSX แผ่นงานเดียว ทุกเซลล์เป็นข้อความ
    ไม่ใช้สูตร ลิงก์ เซลล์รวม หรือแถว/คอลัมน์ซ่อน รหัสซ้ำรวมรายการที่ปิดใช้งานจะไม่ถูกนำเข้า
  </p>
  <details>
    <summary>หัวคอลัมน์และค่าเริ่มต้น</summary>
    <p>
      ต้องมี studentCode, firstName, lastName ใช้แม่แบบสำหรับฟิลด์อื่น วันเกิดและวันรับเข้าใช้
      YYYY-MM-DD (ค.ศ.) ส่วน active ใช้ true / false
    </p>
    <p>
      gender ใช้ male / female / unspecified; status ใช้ studying / graduated / transferred /
      withdrawn / suspended
    </p>
    <p>ใช้ข้อมูลข้อความเรียบ ไม่รองรับชื่อช่วง รูปภาพ ตารางแบบ Excel Table และวัตถุเพิ่มเติม</p>
    <p>
      ช่องว่างใช้ gender=unspecified, status=studying, active=true วันที่ว่างเป็นไม่มีข้อมูล
      ไม่สร้างผู้ปกครอง บัญชีผู้ใช้ หรือการลงทะเบียน ข้อความขึ้นต้น = + - @ ถูกปฏิเสธ รวมถึงโทรศัพท์
      +66 ให้ใช้รูปแบบ 0066 แทน
    </p>
  </details>
  {#if preview}
    <section aria-label="ผลตรวจสอบไฟล์">
      <div class="row between">
        <h2>{preview.fileName}</h2>
        <span>ทั้งหมด {preview.total} · มีข้อผิดพลาด {preview.invalidRows}</span>
      </div>
      <p class="muted">
        ยังไม่บันทึกข้อมูล ตัวอย่างมีอายุ 15 นาทีหลังเลือกไฟล์ กดรหัสเพื่อดูทุกฟิลด์ หากมีข้อผิดพลาด
        ให้แก้ไขไฟล์แล้วเลือกใหม่
      </p>
      <div class="row actions between">
        <label class="row"
          ><input
            type="checkbox"
            bind:checked={errorsOnly}
            disabled={busy}
            onchange={() => changePage(1)}
          />เฉพาะรายการที่มีข้อผิดพลาด</label
        >
        <Button disabled={busy || preview.invalidRows > 0} onclick={commit}
          >ยืนยันนำเข้าทั้งชุด</Button
        >
      </div>
      <DataTable
        caption="ตัวอย่างนำเข้านักเรียน"
        columns={['รายการ', 'รหัสนักเรียน', 'ชื่อ–นามสกุล', 'ผลตรวจสอบ']}
        {rows}
        loading={busy}
      >
        {#snippet row(item)}
          <td>{item.id}</td><td
            ><button
              class="btn-invisible"
              onclick={() => {
                detail = item
                detailOpen = true
              }}>{item.values.studentCode || '(ไม่มีรหัส)'}</button
            ></td
          >
          <td>{item.values.firstName} {item.values.lastName}</td>
          <td
            >{#if item.errors.length}<ul>
                {#each item.errors as issue, index (index)}<li>{issue}</li>{/each}
              </ul>{:else}ผ่าน{/if}</td
          >
        {/snippet}
      </DataTable>
      <Pagination {page} pageSize={25} {total} onchange={changePage} />
    </section>
  {/if}
{/if}
<Dialog bind:open={detailOpen} title="ค่าที่จะนำเข้า">
  {#if detail}<dl>
      {#each Object.entries(detail.values) as [key, value] (key)}<dt>{key}</dt>
        <dd>{value || '—'}</dd>{/each}
    </dl>{/if}
</Dialog>

<style>
  .actions {
    margin: 16px 0;
  }
  .guidance {
    max-width: 900px;
    margin-bottom: 12px;
  }
  details p {
    margin-top: 8px;
    max-width: 900px;
  }
  section {
    margin-top: 24px;
  }
  ul {
    margin: 0;
    padding-left: 18px;
  }
  dl {
    display: grid;
    grid-template-columns: 140px 1fr;
    gap: 8px 16px;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
