<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { RestorePreview } from '../../shared/schemas/restore'
  import Button from '../components/ui/Button.svelte'
  import { unwrap, message } from '../utils/result'
  import { dirty, allowLeave } from '../stores/navigation'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let preview = $state<RestorePreview | null>(null),
    password = $state(''),
    confirmed = $state(false),
    busy = $state(false),
    restarting = $state(false),
    error = $state(''),
    notice = $state(''),
    alive = true,
    latest = $state<{ id: string; phase: 'prepared' | 'complete' | 'aborted' } | null>(null)
  const phases = {
    prepared: 'รอตรวจสถานะเมื่อเปิดใหม่',
    complete: 'กู้คืนสำเร็จ',
    aborted: 'ยกเลิกการกู้คืนและใช้ข้อมูลเดิม',
  }
  onMount(() => {
    if (canEdit)
      void window.school.restores
        .latest()
        .then((result) => {
          if (alive) latest = unwrap(result)
        })
        .catch((cause) => {
          if (alive) error = message(cause)
        })
  })
  async function selectFile() {
    if (busy || !allowLeave()) return
    busy = true
    error = ''
    notice = ''
    preview = null
    password = ''
    confirmed = false
    try {
      const result = unwrap(await window.school.restores.open())
      if (!alive) {
        if (result) void window.school.restores.discard(result.token).catch(() => {})
        return
      }
      preview = result
      dirty.set(!!result)
      if (!result) notice = 'ยกเลิกเลือกไฟล์แล้ว ข้อมูลเดิมไม่เปลี่ยนแปลง'
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  async function discard() {
    if (busy || !preview) return
    busy = true
    error = ''
    try {
      unwrap(await window.school.restores.discard(preview.token))
      if (alive) {
        preview = null
        password = ''
        confirmed = false
        dirty.set(false)
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  async function commit(event: SubmitEvent) {
    event.preventDefault()
    if (busy || !preview || !confirmed || !password) return
    busy = true
    error = ''
    notice = ''
    const input = { token: preview.token, password, confirmed: true as const }
    password = ''
    try {
      const response = await window.school.restores.commit(input)
      if (!response.success && response.error.code !== 'UNAUTHENTICATED') {
        void window.school.restores.discard(input.token).catch(() => {})
        if (alive) {
          preview = null
          confirmed = false
          dirty.set(false)
        }
      }
      const result = unwrap(response)
      if (!alive) return
      if (result) {
        restarting = true
        dirty.set(false)
        notice = 'กำลังเปิดแอปใหม่เพื่อตรวจสถานะกู้คืน'
      } else notice = 'ยกเลิกยืนยันแล้ว ข้อมูลเดิมไม่เปลี่ยนแปลง'
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive && !restarting) busy = false
    }
  }
  async function reveal() {
    if (busy) return
    busy = true
    error = ''
    try {
      unwrap(await window.school.restores.revealSafety())
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
  onDestroy(() => {
    alive = false
    dirty.set(false)
    password = ''
    if (preview && !restarting) void window.school.restores.discard(preview.token).catch(() => {})
  })
</script>

<header class="page-heading">
  <h1>กู้คืนข้อมูล</h1>
  <p class="muted">แทนที่ฐานข้อมูลทั้งโรงเรียนจากไฟล์สำรองที่ตรวจสอบแล้ว</p>
</header>
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if notice}<p role="status">{notice}</p>{/if}
{#if !canEdit}<p>ต้องมีสิทธิ์กู้คืนข้อมูลระดับโรงเรียน</p>{:else}
  <section aria-labelledby="restore-warning" class="warning">
    <h2 id="restore-warning">ข้อมูลหลังจุดสำรองจะถูกแทนที่</h2>
    <p>
      รวมข้อมูลนักเรียน คะแนน การเงิน และบัญชีผู้ใช้
      หลังเปิดใหม่ต้องเข้าสู่ระบบด้วยบัญชีและรหัสผ่านที่อยู่ในไฟล์สำรอง ไม่ใช่รหัสผ่านปัจจุบันเสมอไป
    </p>
    <p>
      ระบบจะเก็บสำเนาข้อมูลปัจจุบันก่อนแทนที่ ปิดเครื่องมืออื่นที่เปิดฐานข้อมูลก่อนดำเนินการ
      ไฟล์ไม่ได้เข้ารหัสและอยู่ในดิสก์เดียวกัน ควรเก็บสำเนาภายนอกที่ปลอดภัยด้วย
    </p>
  </section>
  {#if latest && !preview}
    <section class="latest" aria-label="ผลกู้คืนครั้งล่าสุด">
      <strong>ผลที่บันทึกไว้ล่าสุด: {phases[latest.phase]}</strong>
      <p class="muted">รหัสอ้างอิง <span class="mono">{latest.id}</span></p>
      <Button variant="default" disabled={busy} onclick={reveal}>แสดงสำเนาก่อนกู้คืน</Button>
    </section>
  {/if}
  <div class="row actions">
    <Button variant="default" disabled={busy} onclick={selectFile}
      >เลือกไฟล์สำรองเพื่อตรวจสอบ</Button
    >
    {#if preview}<Button variant="invisible" disabled={busy} onclick={discard}>ทิ้งตัวอย่าง</Button
      >{/if}
  </div>
  {#if busy}<p role="status">
      กำลังตรวจสอบหรือดำเนินการ กรุณารอ หากเริ่มปิดฐานข้อมูลแล้วระบบจะเปิดแอปใหม่
    </p>{/if}
  {#if preview}
    <section class="preview" aria-labelledby="restore-preview">
      <h2 id="restore-preview">ไฟล์ที่ผ่านการตรวจสอบ</h2>
      <dl>
        <dt>ไฟล์</dt>
        <dd class="mono">{preview.fileName}</dd>
        <dt>รุ่นโครงสร้าง</dt>
        <dd>{preview.sourceMigrations} → {preview.migrations} (ตรวจ/อัปเกรดเฉพาะสำเนา)</dd>
        <dt>ตัวอย่างใช้ได้ถึง</dt>
        <dd>
          {new Date(preview.expiresAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })} เวลาไทย
        </dd>
      </dl>
      <p class="muted">
        ตรวจรูปแบบ ประวัติ migration ความสมบูรณ์ ความสัมพันธ์ โรงเรียน และบัญชีผู้ดูแลแล้ว
        การตรวจนี้ไม่ได้ยืนยันว่าคุณทราบรหัสผ่านในไฟล์สำรอง
      </p>
      <form onsubmit={commit}>
        <label class="ack"
          ><input
            type="checkbox"
            bind:checked={confirmed}
            disabled={busy}
          />ฉันยอมรับการแทนที่ข้อมูลทั้งหมด และมีรหัสผ่านผู้ดูแลในไฟล์สำรอง</label
        >
        <label class="password"
          >รหัสผ่านปัจจุบันของคุณ
          <input
            class="control"
            type="password"
            autocomplete="current-password"
            maxlength="128"
            required
            bind:value={password}
            disabled={busy}
          />
        </label>
        <Button type="submit" variant="danger" disabled={busy || !confirmed || !password}
          >ยืนยันกู้คืนด้วยรหัสผ่าน</Button
        >
      </form>
    </section>
  {:else}<p class="muted">
      เลือกไฟล์ก่อนเพื่อสร้างตัวอย่างส่วนตัว ข้อมูลปัจจุบันยังไม่ถูกแทนที่
    </p>{/if}
{/if}

<style>
  section {
    max-width: 900px;
    margin: 16px 0;
  }
  .warning {
    border-left: 1px solid var(--danger-fg);
    padding-left: 16px;
  }
  h2 {
    font-size: 16px;
    margin-bottom: 8px;
  }
  p {
    margin-bottom: 8px;
  }
  .actions {
    margin: 16px 0;
  }
  .preview,
  .latest {
    border: 1px solid var(--border);
    border-radius: var(--radius-default);
    padding: 16px;
  }
  dl {
    display: grid;
    grid-template-columns: 150px 1fr;
    gap: 8px 16px;
    margin-bottom: 12px;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  dt {
    color: var(--fg-muted);
  }
  form {
    display: grid;
    gap: 16px;
    justify-items: start;
  }
  .ack {
    min-height: 32px;
    display: flex;
    align-items: start;
    gap: 8px;
  }
  .password {
    display: grid;
    gap: 8px;
    width: 320px;
    max-width: 100%;
  }
  .mono {
    font-family: var(--font-mono);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
</style>
