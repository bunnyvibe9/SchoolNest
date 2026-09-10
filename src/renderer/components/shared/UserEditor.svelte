<script lang="ts">
  import { onMount } from 'svelte'
  import type { UserSummary, RoleDetails } from '../../../shared/schemas/user'
  import MonoInput from '../mono/MonoInput.svelte'
  import MonoFormField from '../mono/MonoFormField.svelte'
  import MonoButton from '../mono/MonoButton.svelte'
  import MonoCheckbox from '../mono/MonoCheckbox.svelte'
  import AcademicPicker from './AcademicPicker.svelte'
  import { unwrap, message } from '../../utils/result'
  import { dirty } from '../../stores/navigation'
  let {
    existing,
    roles,
    onsaved,
  }: { existing: UserSummary | null; roles: RoleDetails[]; onsaved: () => Promise<void> } = $props()
  let username = $state(''),
    email = $state(''),
    employeeId = $state(''),
    password = $state(''),
    active = $state(true),
    selected = $state<string[]>([]),
    pending = $state(false),
    error = $state('')
  onMount(() => {
    username = existing?.username ?? ''
    email = existing?.email ?? ''
    employeeId = existing?.employeeId ?? ''
    active = existing?.active ?? true
    selected = existing?.roleIds ?? []
  })
  async function save(event: SubmitEvent) {
    event.preventDefault()
    pending = true
    error = ''
    try {
      if (existing)
        unwrap(
          await window.school.users.update({
            id: existing.id,
            email,
            active,
            roleIds: selected,
            employeeId: employeeId || null,
            expectedUpdatedAt: existing.updatedAt,
          }),
        )
      else
        unwrap(
          await window.school.users.create({
            username,
            email,
            password,
            roleIds: selected,
            employeeId: employeeId || null,
          }),
        )
      password = ''
      dirty.set(false)
      await onsaved()
    } catch (cause) {
      error = message(cause)
    } finally {
      pending = false
    }
  }
</script>

<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
  {#if error}<p class="error" role="alert">{error}</p>{/if}<MonoFormField
    id="user-name"
    label="ชื่อผู้ใช้"
    required
    ><MonoInput
      id="user-name"
      required
      disabled={!!existing || pending}
      minlength={3}
      maxlength={64}
      bind:value={username}
    /></MonoFormField
  ><MonoFormField id="user-email" label="อีเมล"
    ><MonoInput id="user-email" type="email" disabled={pending} bind:value={email} /></MonoFormField
  >{#if !existing}<MonoFormField
      id="new-password"
      label="รหัสผ่านเริ่มต้น"
      required
      hint="อย่างน้อย 12 ตัวอักษร"
      ><MonoInput
        id="new-password"
        type="password"
        autocomplete="new-password"
        required
        minlength={12}
        maxlength={128}
        disabled={pending}
        bind:value={password}
      /></MonoFormField
    >{:else}<MonoCheckbox label="เปิดใช้งานบัญชี" disabled={pending} bind:checked={active} />{/if}
  <MonoFormField id="profile-employee" label="ประวัติบุคลากร (สำหรับบัญชีครู)"
    ><AcademicPicker
      kind="employee"
      id="profile-employee"
      label="ประวัติบุคลากร"
      value={employeeId}
      disabled={pending}
      onchange={(id) => {
        employeeId = id
        dirty.set(true)
      }}
    /></MonoFormField
  >
  <fieldset disabled={pending}>
    <legend>บทบาท</legend>
    <div class="role-options">
      {#each roles as role (role.id)}<label
          ><input type="checkbox" value={role.id} bind:group={selected} />
          {role.name} <span class="mono muted">{role.code}</span></label
        >{/each}
    </div>
    <p class="muted">
      บทบาทครู นักเรียน และผู้ปกครองต้องผูกประวัติก่อน
      ระบบจะไม่อนุญาตให้มอบบทบาทเหล่านี้โดยไม่มีประวัติ
    </p>
  </fieldset>
  <MonoButton type="submit" loading={pending}>บันทึกผู้ใช้</MonoButton>
</form>

<style>
  fieldset {
    border: 1px solid var(--border);
    padding: 16px;
  }
  legend {
    padding: 0 8px;
    font-weight: 600;
  }
  .role-options {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 16px;
  }
  input {
    accent-color: var(--fg);
  }
  label {
    display: grid;
    grid-template-columns: 20px 1fr;
  }
  label span {
    grid-column: 2;
    font-size: 11px;
  }
</style>
