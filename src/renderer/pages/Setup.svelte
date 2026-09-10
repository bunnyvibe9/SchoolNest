<script lang="ts">
  import MonoButton from '../components/mono/MonoButton.svelte'
  import MonoInput from '../components/mono/MonoInput.svelte'
  import MonoTextarea from '../components/mono/MonoTextarea.svelte'
  import MonoFormField from '../components/mono/MonoFormField.svelte'
  import MonoDatePicker from '../components/mono/MonoDatePicker.svelte'
  import { setupSchema, type SetupInput } from '../../shared/schemas/setup'
  import { message, unwrap } from '../utils/result'
  let { oncomplete }: { oncomplete: () => Promise<void> } = $props()
  const steps = [
    'ยินดีต้อนรับ',
    'ข้อมูลโรงเรียน',
    'ปีการศึกษา',
    'ภาคเรียน',
    'บัญชีผู้ดูแล',
    'ตรวจสอบข้อมูล',
  ]
  let step = $state(0)
  let saving = $state(false)
  let error = $state('')
  let confirmation = $state('')
  let dirty = $state(false)
  let data = $state<SetupInput>({
    school: { code: '', nameTh: '', nameEn: '', address: '', phone: '', email: '' },
    academicYear: { name: '', startDate: '', endDate: '' },
    semester: { name: 'ภาคเรียนที่ 1', termNo: 1, startDate: '', endDate: '' },
    admin: { username: '', password: '' },
  })
  function beforeUnload(event: BeforeUnloadEvent) {
    if (dirty && !saving) {
      event.preventDefault()
      event.returnValue = ''
    }
  }
  async function next(event: SubmitEvent) {
    event.preventDefault()
    error = ''
    if (step < 5) {
      if (step === 4 && data.admin.password !== confirmation) {
        error = 'รหัสผ่านทั้งสองช่องไม่ตรงกัน'
        return
      }
      step++
      return
    }
    const parsed = setupSchema.safeParse(data)
    if (!parsed.success) {
      error = parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(' · ')
      return
    }
    saving = true
    try {
      unwrap(await window.school.setup.complete(parsed.data))
      dirty = false
      data.admin.password = ''
      confirmation = ''
      await oncomplete()
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
</script>

<svelte:window onbeforeunload={beforeUnload} />
<div class="auth-shell">
  <aside class="auth-aside">
    <div>
      <div class="brand">SCHOOL/</div>
      <p class="muted">ระบบบริหารจัดการโรงเรียน</p>
      <ol class="step-list">
        {#each steps as label, index (label)}<li
            class:current={step === index}
            aria-current={step === index ? 'step' : undefined}
          >
            <span class="mono">{String(index + 1).padStart(2, '0')}</span>{label}
          </li>{/each}
      </ol>
    </div>
    <div class="muted">
      <p>ข้อมูลของโรงเรียน อยู่บนเครื่องของคุณ</p>
      <span class="mono">LOCAL-FIRST / DESKTOP</span>
    </div>
  </aside>
  <main class="auth-content">
    <form class="auth-form stack" onsubmit={next} oninput={() => (dirty = true)}>
      <div class="page-header">
        <h1>{steps[step]}</h1>
        <span class="mono muted">{step + 1} / 6</span>
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <fieldset disabled={saving} class="stack">
        {#if step === 0}<h2>เริ่มต้นพื้นที่ทำงานของโรงเรียน</h2>
          <p class="muted">
            ตั้งค่าข้อมูลโรงเรียน ปีการศึกษา และบัญชีผู้ดูแลในครั้งเดียว
            ข้อมูลจะบันทึกเมื่อคุณยืนยันในขั้นตอนสุดท้าย
          </p>
          <hr class="rule" />
          <p>
            เตรียมชื่อโรงเรียน ช่วงวันเปิด–ปิดปีการศึกษา และรหัสผ่านผู้ดูแลอย่างน้อย 12 ตัวอักษร
          </p>
        {:else if step === 1}
          <div class="field-grid">
            <MonoFormField id="school-code" label="รหัสโรงเรียน" required
              ><MonoInput
                id="school-code"
                required
                maxlength={30}
                bind:value={data.school.code}
              /></MonoFormField
            ><MonoFormField id="school-name" label="ชื่อโรงเรียน (ไทย)" required
              ><MonoInput
                id="school-name"
                required
                maxlength={200}
                bind:value={data.school.nameTh}
              /></MonoFormField
            >
          </div>
          <MonoFormField id="school-en" label="ชื่อโรงเรียน (อังกฤษ)"
            ><MonoInput
              id="school-en"
              maxlength={200}
              bind:value={data.school.nameEn}
            /></MonoFormField
          >
          <MonoFormField id="school-address" label="ที่อยู่"
            ><MonoTextarea
              id="school-address"
              rows={3}
              maxlength={1000}
              bind:value={data.school.address}
            /></MonoFormField
          >
          <div class="field-grid">
            <MonoFormField id="school-phone" label="โทรศัพท์"
              ><MonoInput
                id="school-phone"
                type="tel"
                maxlength={30}
                bind:value={data.school.phone}
              /></MonoFormField
            ><MonoFormField id="school-email" label="อีเมล"
              ><MonoInput
                id="school-email"
                type="email"
                bind:value={data.school.email}
              /></MonoFormField
            >
          </div>
        {:else if step === 2}
          <MonoFormField id="year-name" label="ปีการศึกษา" hint="เช่น 2569" required
            ><MonoInput
              id="year-name"
              required
              maxlength={200}
              bind:value={data.academicYear.name}
            /></MonoFormField
          >
          <div class="field-grid">
            <MonoFormField id="year-start" label="วันเริ่มต้น" required
              ><MonoDatePicker
                id="year-start"
                required
                bind:value={data.academicYear.startDate}
              /></MonoFormField
            ><MonoFormField id="year-end" label="วันสิ้นสุด" required
              ><MonoDatePicker
                id="year-end"
                required
                min={data.academicYear.startDate}
                bind:value={data.academicYear.endDate}
              /></MonoFormField
            >
          </div>
        {:else if step === 3}
          <MonoFormField id="semester-name" label="ชื่อภาคเรียน" required
            ><MonoInput
              id="semester-name"
              required
              maxlength={200}
              bind:value={data.semester.name}
            /></MonoFormField
          >
          <div class="field-grid">
            <MonoFormField id="term-start" label="วันเริ่มต้น" required
              ><MonoDatePicker
                id="term-start"
                required
                min={data.academicYear.startDate}
                max={data.academicYear.endDate}
                bind:value={data.semester.startDate}
              /></MonoFormField
            ><MonoFormField id="term-end" label="วันสิ้นสุด" required
              ><MonoDatePicker
                id="term-end"
                required
                min={data.semester.startDate || data.academicYear.startDate}
                max={data.academicYear.endDate}
                bind:value={data.semester.endDate}
              /></MonoFormField
            >
          </div>
        {:else if step === 4}
          <MonoFormField
            id="admin-username"
            label="ชื่อผู้ใช้"
            hint="ใช้ a–z, 0–9, จุด, ขีดกลาง หรือขีดล่าง"
            required
            ><MonoInput
              id="admin-username"
              required
              minlength={3}
              maxlength={64}
              pattern="[a-zA-Z0-9._\-]+"
              autocomplete="username"
              bind:value={data.admin.username}
            /></MonoFormField
          >
          <MonoFormField id="admin-password" label="รหัสผ่าน" hint="อย่างน้อย 12 ตัวอักษร" required
            ><MonoInput
              id="admin-password"
              type="password"
              required
              minlength={12}
              maxlength={128}
              autocomplete="new-password"
              bind:value={data.admin.password}
            /></MonoFormField
          >
          <MonoFormField id="admin-confirm" label="ยืนยันรหัสผ่าน" required
            ><MonoInput
              id="admin-confirm"
              type="password"
              required
              minlength={12}
              maxlength={128}
              autocomplete="new-password"
              bind:value={confirmation}
            /></MonoFormField
          >
        {:else}
          <dl>
            <dt>โรงเรียน</dt>
            <dd>{data.school.nameTh}</dd>
            <dt>ปีการศึกษา</dt>
            <dd>{data.academicYear.name} / {data.semester.name}</dd>
            <dt>ผู้ดูแลระบบ</dt>
            <dd class="mono">{data.admin.username}</dd>
          </dl>
          <p class="muted">
            เมื่อบันทึกแล้ว คุณจะเข้าสู่หน้าล็อกอินด้วยบัญชีที่สร้างไว้
            ไม่มีการส่งข้อมูลออกจากเครื่อง
          </p>
        {/if}
      </fieldset>
      <div class="row between">
        <MonoButton
          variant="secondary"
          disabled={step === 0 || saving}
          onclick={() => {
            step--
            error = ''
          }}>ย้อนกลับ</MonoButton
        ><MonoButton type="submit" loading={saving}
          >{step === 5 ? 'สร้างโรงเรียน' : step === 0 ? 'เริ่มตั้งค่า' : 'ถัดไป'}</MonoButton
        >
      </div>
    </form>
  </main>
</div>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  dl {
    display: grid;
    grid-template-columns: 140px 1fr;
    gap: 20px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
</style>
