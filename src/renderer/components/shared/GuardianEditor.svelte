<script lang="ts">
  import { untrack } from 'svelte'
  import type { GuardianDetails, GuardianData } from '../../../shared/schemas/student'
  import FormControl from '../ui/FormControl.svelte'
  import TextInput from '../ui/TextInput.svelte'
  import Button from '../ui/Button.svelte'
  import { dirty } from '../../stores/navigation'
  import { unwrap, message } from '../../utils/result'
  let {
    existing,
    onsaved,
    oncancel,
    saving = $bindable(false),
  }: {
    existing: GuardianDetails
    onsaved: () => Promise<void>
    oncancel: () => void
    saving?: boolean
  } = $props()
  let data = $state<GuardianData>(
      untrack(() => ({
        firstName: existing.firstName,
        lastName: existing.lastName,
        phone: existing.phone,
        email: existing.email,
        address: existing.address,
        occupation: existing.occupation,
      })),
    ),
    error = $state('')
  const fields = [
    { key: 'firstName', label: 'ชื่อผู้ปกครอง' },
    { key: 'lastName', label: 'นามสกุลผู้ปกครอง' },
    { key: 'phone', label: 'โทรศัพท์ผู้ปกครอง' },
    { key: 'email', label: 'อีเมลผู้ปกครอง' },
    { key: 'occupation', label: 'อาชีพผู้ปกครอง' },
  ] as const
  async function save(event: SubmitEvent) {
    event.preventDefault()
    saving = true
    error = ''
    try {
      unwrap(
        await window.school.students.updateGuardian({
          id: existing.id,
          expectedUpdatedAt: existing.updatedAt,
          data: $state.snapshot(data),
        }),
      )
      dirty.set(false)
      await onsaved()
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
</script>

<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
  <p class="muted">
    ข้อมูลผู้ปกครองนี้ใช้ร่วมกันกับนักเรียนที่เชื่อมโยงทั้งหมด
    การแก้ไขจะแสดงในทุกประวัติที่เกี่ยวข้อง
  </p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#each fields as field (field.key)}<FormControl
      id={`edit-guardian-${field.key}`}
      label={field.label}
      ><TextInput
        id={`edit-guardian-${field.key}`}
        bind:value={data[field.key]}
        disabled={saving}
        required={field.key === 'firstName' || field.key === 'lastName'}
        type={field.key === 'email' ? 'email' : 'text'}
      /></FormControl
    >{/each}
  <FormControl id="edit-guardian-address" label="ที่อยู่ผู้ปกครอง"
    ><textarea
      class="control"
      id="edit-guardian-address"
      bind:value={data.address}
      disabled={saving}
    ></textarea></FormControl
  >
  <div class="dialog-actions">
    <Button variant="default" disabled={saving} onclick={oncancel}>ยกเลิก</Button><Button
      type="submit"
      loading={saving}>บันทึกผู้ปกครอง</Button
    >
  </div>
</form>
