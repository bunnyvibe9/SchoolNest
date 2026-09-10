<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import TextInput from '../components/ui/TextInput.svelte'
  import Textarea from '../components/ui/Textarea.svelte'
  import FormControl from '../components/ui/FormControl.svelte'
  import Button from '../components/ui/Button.svelte'
  import Toast from '../components/ui/Toast.svelte'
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
    <h1>ข้อมูลโรงเรียน</h1>
    <p class="muted">จัดการชื่อโรงเรียนและข้อมูลติดต่อ</p>
  </div>
</div>
{#if error}<div class="stack">
    <p class="error" role="alert">{error}</p>
    {#if !input}<Button onclick={load}>ลองอีกครั้ง</Button>{/if}
  </div>{/if}
{#if input}<form class="stack school-form" onsubmit={save} oninput={() => dirty.set(true)}>
    <fieldset disabled={!canEdit || pending} class="stack">
      <div class="field-grid">
        <FormControl id="code" label="รหัสโรงเรียน" required
          ><TextInput id="code" required maxlength={30} bind:value={input.code} /></FormControl
        ><FormControl id="nameTh" label="ชื่อโรงเรียน (ไทย)" required
          ><TextInput id="nameTh" required maxlength={200} bind:value={input.nameTh} /></FormControl
        >
      </div>
      <FormControl id="nameEn" label="ชื่อโรงเรียน (อังกฤษ)"
        ><TextInput id="nameEn" maxlength={200} bind:value={input.nameEn} /></FormControl
      ><FormControl id="address" label="ที่อยู่"
        ><Textarea id="address" maxlength={1000} rows={3} bind:value={input.address} /></FormControl
      >
      <div class="field-grid">
        <FormControl id="phone" label="โทรศัพท์"
          ><TextInput id="phone" type="tel" maxlength={30} bind:value={input.phone} /></FormControl
        ><FormControl id="email" label="อีเมล"
          ><TextInput id="email" type="email" bind:value={input.email} /></FormControl
        >
      </div>
    </fieldset>
    {#if canEdit}<div class="row">
        <Button type="submit" loading={pending} disabled={!$dirty}>บันทึกข้อมูลโรงเรียน</Button
        ><span class="muted">{$dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'ข้อมูลเป็นปัจจุบัน'}</span>
      </div>{/if}
  </form>{:else if !error}<p role="status">กำลังโหลดข้อมูลโรงเรียน…</p>{/if}
<Toast message={toast} onclose={() => (toast = '')} />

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
