<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import MonoInput from '../components/mono/MonoInput.svelte'
  import MonoTextarea from '../components/mono/MonoTextarea.svelte'
  import MonoFormField from '../components/mono/MonoFormField.svelte'
  import MonoButton from '../components/mono/MonoButton.svelte'
  import MonoToast from '../components/mono/MonoToast.svelte'
  import { schoolUpdateSchema, type SchoolUpdateInput } from '../../shared/schemas/school'
  import { unwrap, message } from '../utils/result'
  import { dirty } from '../stores/navigation'
  let { canEdit, onchange }: { canEdit: boolean; onchange: () => Promise<void> } = $props()
  let input = $state<SchoolUpdateInput | null>(null),
    error = $state(''),
    toast = $state(''),
    pending = $state(false)
  async function load() {
    error = ''
    try {
      const school = unwrap(await window.school.school.get())
      input = {
        code: school.code,
        nameTh: school.nameTh,
        nameEn: school.nameEn ?? '',
        address: school.address ?? '',
        phone: school.phone ?? '',
        email: school.email ?? '',
        expectedUpdatedAt: school.updatedAt,
      }
      dirty.set(false)
    } catch (cause) {
      error = message(cause)
    }
  }
  async function save(event: SubmitEvent) {
    event.preventDefault()
    pending = true
    error = ''
    try {
      if (!input) return
      const result = unwrap(await window.school.school.update(schoolUpdateSchema.parse(input)))
      input.expectedUpdatedAt = result.updatedAt
      dirty.set(false)
      toast = 'บันทึกข้อมูลโรงเรียนแล้ว'
      await onchange()
    } catch (cause) {
      error = message(cause)
    } finally {
      pending = false
    }
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => dirty.set(false))
</script>

<div class="page-header">
  <div>
    <p class="mono muted">SCHOOL SETTINGS</p>
    <h1>ข้อมูลโรงเรียน</h1>
  </div>
</div>
{#if error}<div class="stack">
    <p class="error" role="alert">{error}</p>
    {#if !input}<MonoButton onclick={load}>ลองอีกครั้ง</MonoButton>{/if}
  </div>{/if}
{#if input}<form class="stack school-form" onsubmit={save} oninput={() => dirty.set(true)}>
    <fieldset disabled={!canEdit || pending} class="stack">
      <div class="field-grid">
        <MonoFormField id="code" label="รหัสโรงเรียน" required
          ><MonoInput id="code" required maxlength={30} bind:value={input.code} /></MonoFormField
        ><MonoFormField id="nameTh" label="ชื่อโรงเรียน (ไทย)" required
          ><MonoInput
            id="nameTh"
            required
            maxlength={200}
            bind:value={input.nameTh}
          /></MonoFormField
        >
      </div>
      <MonoFormField id="nameEn" label="ชื่อโรงเรียน (อังกฤษ)"
        ><MonoInput id="nameEn" maxlength={200} bind:value={input.nameEn} /></MonoFormField
      ><MonoFormField id="address" label="ที่อยู่"
        ><MonoTextarea
          id="address"
          maxlength={1000}
          rows={3}
          bind:value={input.address}
        /></MonoFormField
      >
      <div class="field-grid">
        <MonoFormField id="phone" label="โทรศัพท์"
          ><MonoInput
            id="phone"
            type="tel"
            maxlength={30}
            bind:value={input.phone}
          /></MonoFormField
        ><MonoFormField id="email" label="อีเมล"
          ><MonoInput id="email" type="email" bind:value={input.email} /></MonoFormField
        >
      </div>
    </fieldset>
    {#if canEdit}<div class="row">
        <MonoButton type="submit" loading={pending} disabled={!$dirty}
          >บันทึกข้อมูลโรงเรียน</MonoButton
        ><span class="muted">{$dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'ข้อมูลเป็นปัจจุบัน'}</span>
      </div>{/if}
  </form>{:else if !error}<p role="status">กำลังโหลดข้อมูลโรงเรียน…</p>{/if}
<MonoToast message={toast} onclose={() => (toast = '')} />

<style>
  .school-form {
    max-width: 800px;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
</style>
