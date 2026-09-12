<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { BackupStatus } from '../../shared/types/backup'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import { unwrap, message } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let status = $state<BackupStatus | null>(null),
    busy = $state(false),
    error = $state(''),
    notice = $state(''),
    alive = true
  const kinds = { automatic: 'อัตโนมัติ', manual: 'ด้วยตนเอง', 'pre-migration': 'ก่อนอัปเกรด' }
  const rows = $derived(status?.files.map((file) => ({ ...file, id: file.fileName })) ?? [])
  async function load() {
    if (busy) return
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.backups.status())
      if (alive) status = result
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  async function togglePolicy() {
    if (busy || !status || status.busy || !status.canManagePolicy) return
    const enabled = status.policy.invalid || !status.policy.enabled
    if (
      !window.confirm(
        enabled
          ? 'เปิดการสำรองอัตโนมัติหรือไม่? ระบบจะตรวจอีกครั้งภายในหนึ่งนาทีขณะเปิดแอป'
          : 'ปิดการสำรองอัตโนมัติหรือไม่? ระบบจะไม่สร้างหรือล้างชุดอัตโนมัติจนกว่าจะเปิดอีกครั้ง คุณยังสำรองด้วยตนเองได้',
      )
    )
      return
    busy = true
    error = ''
    notice = ''
    try {
      const policy = unwrap(
        await window.school.backups.savePolicy({
          enabled,
          expectedUpdatedAt: status.policy.updatedAt,
          confirmed: true,
        }),
      )
      if (alive) {
        status = { ...status, policy }
        notice = 'บันทึกการสำรองอัตโนมัติแล้ว'
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  async function create() {
    if (busy) return
    busy = true
    error = ''
    notice = ''
    try {
      const result = unwrap(await window.school.backups.create())
      if (!alive) return
      notice = `สำรองสำเร็จ: ${result.fileName}`
      const current = unwrap(await window.school.backups.status())
      if (alive) status = current
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  async function reveal() {
    try {
      unwrap(await window.school.backups.reveal())
    } catch (cause) {
      if (alive) error = message(cause)
    }
  }
  onMount(() => {
    if (canEdit) void load()
  })
  onDestroy(() => {
    alive = false
  })
</script>

<header class="page-heading">
  <h1>สำรองข้อมูล</h1>
  <p class="muted">ภาพฐานข้อมูลทั้งโรงเรียนที่ตรวจสอบแล้ว รวมข้อมูลผู้ใช้และข้อมูลส่วนบุคคล</p>
</header>
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if notice}<p role="status" class="notice">{notice}</p>{/if}
{#if !canEdit}<p>ต้องมีสิทธิ์สำรองข้อมูลระดับโรงเรียน</p>{:else}
  <div class="row actions">
    <Button disabled={busy || status?.busy} onclick={create}>สำรองเดี๋ยวนี้</Button>
    <Button variant="default" disabled={busy} onclick={load}>โหลดสถานะใหม่</Button>
    <Button variant="default" onclick={reveal}>แสดงโฟลเดอร์สำรอง</Button>
  </div>
  {#if status}
    <div class="row actions">
      <strong>สำรองอัตโนมัติ: {status.policy.enabled ? 'เปิด' : 'ปิด'}</strong>
      {#if status.canManagePolicy}<Button
          variant="default"
          disabled={busy || status.busy}
          onclick={togglePolicy}
        >
          {status.policy.invalid
            ? 'ตั้งค่าให้เปิดการสำรองอัตโนมัติ'
            : status.policy.enabled
              ? 'ปิดการสำรองอัตโนมัติ'
              : 'เปิดการสำรองอัตโนมัติ'}
        </Button>{/if}
    </div>
    {#if !status.policy.enabled}<p class="error" role="alert">
        ปิดการสำรองอัตโนมัติอยู่ กรุณาสำรองด้วยตนเองเป็นประจำเพื่อป้องกันข้อมูลสูญหาย
      </p>{/if}
    {#if status.policy.invalid}<p class="error" role="alert">
        ค่าที่เก็บไว้ไม่ถูกต้อง ระบบจึงเปิดการสำรองอัตโนมัติเพื่อความปลอดภัย กรุณาตั้งค่าใหม่
      </p>{/if}
  {/if}
  <p class="muted guidance">
    เมื่อเปิดใช้งาน สำรองอัตโนมัติวันละครั้งตามเวลาไทยขณะเปิดแอป
    ตรวจทุกนาทีและทำชดเชยเมื่อเปิดครั้งถัดไป เก็บอัตโนมัติล่าสุด 30 ชุด
    ไม่ลบชุดที่สำรองด้วยตนเองหรือก่อนอัปเกรด
  </p>
  <p class="guidance">
    ไฟล์ไม่ได้เข้ารหัสและอยู่ในเครื่องเดียวกัน
    ควรคัดลอกไฟล์สำรองที่เสร็จแล้วไปยังสื่อภายนอกที่ปลอดภัย อย่าคัดลอกเฉพาะ school.db
    ขณะที่แอปเปิดอยู่
  </p>
  <p class="muted guidance">
    ผู้มีสิทธิ์กู้คืนสามารถใช้เมนู “กู้คืนข้อมูล” เพื่อตรวจไฟล์และยืนยันรหัสผ่านก่อนแทนที่
    อย่าแทนที่ฐานข้อมูลที่กำลังเปิดด้วยตนเอง
  </p>
  {#if busy || status?.busy}<p role="status">
      กำลังดำเนินการสำรองหรือโหลดสถานะ กรุณารอและโหลดสถานะใหม่ก่อนปิดหน้าต่าง
    </p>{/if}
  {#if status?.automaticError && status.policy.enabled}<p role="alert" class="error">
      สำรองอัตโนมัติไม่สำเร็จ ระบบจะลองใหม่ กรุณาตรวจพื้นที่ดิสก์และสิทธิ์โฟลเดอร์
    </p>{/if}
  {#if status?.retentionError}<p role="alert" class="error">
      มีไฟล์สำรองใหม่แล้ว แต่ลบชุดอัตโนมัติเก่าบางส่วนไม่ได้ จึงอาจเหลือเกิน 30 ชุด
    </p>{/if}
  <DataTable
    caption="ไฟล์สำรองที่เสร็จแล้ว"
    columns={['ประเภท', 'สร้างเมื่อ (เวลาไทย)', 'ขนาด', 'ชื่อไฟล์']}
    {rows}
    loading={busy}
  >
    {#snippet row(file)}
      <td>{kinds[file.kind]}</td><td
        >{new Date(file.createdAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}</td
      >
      <td>{(file.bytes / 1024 / 1024).toFixed(2)} MiB</td><td class="filename">{file.fileName}</td>
    {/snippet}
  </DataTable>
  {#if status}<p class="muted">
      แสดงล่าสุด {status.files.length} จากทั้งหมด {status.total} ชุด · รายการไม่รวมไฟล์ชั่วคราว
    </p>{/if}
{/if}

<style>
  .actions {
    margin: 16px 0;
  }
  .guidance {
    max-width: 900px;
    margin-bottom: 12px;
  }
  .filename,
  .notice {
    overflow-wrap: anywhere;
  }
  .filename {
    font-family: var(--font-mono);
    font-size: 12px;
  }
</style>
