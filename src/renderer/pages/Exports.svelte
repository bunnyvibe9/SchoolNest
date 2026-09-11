<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { exportSchema, exportDomains, type ExportInput } from '../../shared/schemas/export'
  import Button from '../components/ui/Button.svelte'
  import { message, unwrap } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let kind = $state<ExportInput['kind']>('students'),
    format = $state<ExportInput['format']>('xlsx'),
    search = $state(''),
    from = $state(''),
    to = $state(''),
    includeHistory = $state(false),
    busy = $state(false),
    ready = $state(false),
    error = $state(''),
    notice = $state(''),
    permissions = $state<string[]>([]),
    alive = true
  const labels = {
    students: 'ทะเบียนนักเรียน',
    attendance: 'การเข้าเรียน (นักเรียน × คาบ)',
    grades: 'ผลการเรียนที่สรุปแล้ว',
    invoices: 'ใบแจ้งหนี้ (สรุปรายใบ)',
    payments: 'การรับชำระ (ต่อใบจัดสรร)',
  }
  const kinds = $derived(
    (Object.keys(labels) as ExportInput['kind'][]).filter(
      (k) =>
        permissions.includes(`${exportDomains[k]}.read`) &&
        permissions.includes(`${exportDomains[k]}.export`) &&
        (k !== 'students' || canEdit),
    ),
  )
  onMount(() => {
    void window.school.auth
      .current()
      .then((result) => {
        if (!alive) return
        if (result.success && result.data) {
          permissions = result.data.permissions
          kind = kinds[0] ?? 'students'
        } else error = 'กรุณาเข้าสู่ระบบอีกครั้ง'
        ready = true
      })
      .catch((cause) => {
        if (alive) {
          error = message(cause)
          ready = true
        }
      })
  })
  onDestroy(() => {
    alive = false
  })
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (busy) return
    busy = true
    error = ''
    notice = ''
    try {
      const input = exportSchema.parse({
          kind,
          format,
          search,
          includeHistory,
          ...(kind !== 'students' ? { ...(from ? { from } : {}), ...(to ? { to } : {}) } : {}),
        }),
        result = unwrap(await window.school.exports.save(input))
      if (alive)
        notice = result.cancelled
          ? 'ยกเลิกการเลือกไฟล์แล้ว'
          : `ส่งออก ${result.rows} แถวแล้ว: ${result.fileName}`
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      if (alive) busy = false
    }
  }
</script>

<div class="page-header">
  <div>
    <h1>ส่งออกข้อมูล</h1>
    <p class="muted">
      เลือกข้อมูลที่มีทั้งสิทธิ์อ่านและส่งออก ระบบตรวจขอบเขตอีกครั้งก่อนบันทึกไฟล์
    </p>
  </div>
</div>
{#if error}<p class="error" role="alert">{error}</p>{/if}{#if notice}<p role="status">
    {notice}
  </p>{/if}
{#if kinds.length}<form onsubmit={save}>
    <fieldset disabled={busy}>
      <div class="form-grid">
        <label
          >ชุดข้อมูล<select
            class="control"
            bind:value={kind}
            onchange={() => {
              notice = ''
              error = ''
            }}
            >{#each kinds as k (k)}<option value={k}>{labels[k]}</option>{/each}</select
          ></label
        ><label
          >รูปแบบไฟล์<select class="control" bind:value={format}
            ><option value="xlsx">XLSX — เก็บทุกค่าเป็นข้อความ</option><option value="csv"
              >CSV — UTF-8 พร้อม BOM</option
            ></select
          ></label
        ><label class="wide"
          >ค้นหารหัส ชื่อ หรือเอกสาร<input
            class="control"
            bind:value={search}
            maxlength="100"
          /></label
        >{#if kind !== 'students'}<label
            >ตั้งแต่วันที่<input class="control" type="date" bind:value={from} /></label
          ><label>ถึงวันที่<input class="control" type="date" bind:value={to} min={from} /></label
          >{/if}
      </div>
      <label class="row"
        ><input type="checkbox" bind:checked={includeHistory} />{kind === 'students'
          ? 'รวมทะเบียนที่เก็บเข้าประวัติ'
          : 'รวมรายการยกเลิก / ฉบับที่เปิดแก้ไข'}</label
      >
      <p class="muted">
        {kind === 'attendance'
          ? 'ช่วงวันที่คาบเรียน; ช่องว่างหมายถึงยังไม่ระบุ ไม่ใช่ขาดเรียน'
          : kind === 'grades'
            ? 'ช่วงวันที่รายชื่อในฉบับสรุปผล; ไม่รวมคะแนนที่ยังไม่สรุป'
            : kind === 'invoices'
              ? 'ช่วงวันที่ออกใบแจ้งหนี้; ยอดชำระและคงค้างเป็นสถานะล่าสุด ไม่ใช่งบย้อนหลัง'
              : kind === 'payments'
                ? 'ช่วงวันที่รับชำระ; หนึ่งแถวต่อการจัดสรรให้ใบแจ้งหนี้ ยอดคือจำนวนเงินที่จัดสรร'
                : 'ทะเบียนตามข้อมูลปัจจุบัน; ไม่รวมข้อมูลผู้ปกครอง'}
      </p>
      <Button type="submit" loading={busy}>เลือกที่บันทึกและส่งออก</Button>
    </fieldset>
  </form>{:else if !ready}<p role="status">กำลังตรวจสอบสิทธิ์…</p>{:else}<p>
    ไม่มีชุดข้อมูลที่มีสิทธิ์อ่านและส่งออกครบ กรุณาติดต่อผู้ดูแลระบบ
  </p>{/if}
<p class="muted notes">
  สูงสุด 10,000 แถว / 20 MB ต่อไฟล์ หากเกินระบบจะไม่ตัดข้อมูลแต่ให้จำกัดตัวกรอง
  ค่าที่เสี่ยงเป็นสูตรจะเติมเครื่องหมาย ' นำหน้า เลือก XLSX เพื่อรักษารหัสและวันที่ใน Excel;
  เมื่อนำเข้า CSV ให้กำหนดคอลัมน์เป็นข้อความ ไฟล์อาจมีข้อมูลส่วนบุคคล โปรดเก็บในตำแหน่งที่ปลอดภัย
  รายการยกเลิกมีไว้ตรวจสอบ ไม่ควรรวมเป็นยอดปัจจุบัน
</p>

<style>
  label:not(.row) {
    display: grid;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
  }
  fieldset > .muted {
    margin-bottom: 12px;
  }
  form {
    max-width: 800px;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
  }
  .form-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin: 16px 0;
  }
  .wide {
    grid-column: 1/-1;
  }
  .row {
    margin: 16px 0;
  }
  .notes {
    max-width: 850px;
    margin-top: 24px;
  }
</style>
