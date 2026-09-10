<script lang="ts">
  import MonoInput from '../mono/MonoInput.svelte'
  import MonoButton from '../mono/MonoButton.svelte'
  import MonoFormField from '../mono/MonoFormField.svelte'
  import { unwrap, message } from '../../utils/result'
  let { userId, onsaved }: { userId: string; onsaved: () => Promise<void> } = $props()
  let password = $state(''),
    confirm = $state(''),
    error = $state(''),
    pending = $state(false)
  async function save(event: SubmitEvent) {
    event.preventDefault()
    error = ''
    if (password !== confirm) {
      error = 'รหัสผ่านทั้งสองช่องไม่ตรงกัน'
      return
    }
    pending = true
    try {
      unwrap(await window.school.users.resetPassword({ id: userId, password }))
      password = ''
      confirm = ''
      await onsaved()
    } catch (cause) {
      error = message(cause)
    } finally {
      pending = false
    }
  }
</script>

<form class="stack" onsubmit={save}>
  <p class="muted">ผู้ใช้จะต้องเข้าสู่ระบบใหม่หลังเปลี่ยนรหัสผ่าน</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}<MonoFormField
    id="reset-password"
    label="รหัสผ่านใหม่"
    required
    ><MonoInput
      id="reset-password"
      type="password"
      autocomplete="new-password"
      required
      minlength={12}
      maxlength={128}
      disabled={pending}
      bind:value={password}
    /></MonoFormField
  ><MonoFormField id="reset-confirm" label="ยืนยันรหัสผ่านใหม่" required
    ><MonoInput
      id="reset-confirm"
      type="password"
      autocomplete="new-password"
      required
      minlength={12}
      maxlength={128}
      disabled={pending}
      bind:value={confirm}
    /></MonoFormField
  ><MonoButton type="submit" loading={pending}>เปลี่ยนรหัสผ่าน</MonoButton>
</form>
