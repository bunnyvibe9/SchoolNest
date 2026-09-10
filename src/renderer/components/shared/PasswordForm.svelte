<script lang="ts">
  import TextInput from '../ui/TextInput.svelte'
  import Button from '../ui/Button.svelte'
  import FormControl from '../ui/FormControl.svelte'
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
  {#if error}<p class="error" role="alert">{error}</p>{/if}<FormControl
    id="reset-password"
    label="รหัสผ่านใหม่"
    required
    ><TextInput
      id="reset-password"
      type="password"
      autocomplete="new-password"
      required
      minlength={12}
      maxlength={128}
      disabled={pending}
      bind:value={password}
    /></FormControl
  ><FormControl id="reset-confirm" label="ยืนยันรหัสผ่านใหม่" required
    ><TextInput
      id="reset-confirm"
      type="password"
      autocomplete="new-password"
      required
      minlength={12}
      maxlength={128}
      disabled={pending}
      bind:value={confirm}
    /></FormControl
  ><Button type="submit" loading={pending}>เปลี่ยนรหัสผ่าน</Button>
</form>
