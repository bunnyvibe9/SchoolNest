<script lang="ts">
  import schoolnestIcon from '../assets/schoolnest.svg'
  import Button from '../components/ui/Button.svelte'
  import TextInput from '../components/ui/TextInput.svelte'
  import FormControl from '../components/ui/FormControl.svelte'
  import { message, unwrap } from '../utils/result'
  import type { SessionUser } from '../../shared/types/api'
  let { schoolName, onlogin }: { schoolName: string; onlogin: (user: SessionUser) => void } =
    $props()
  let username = $state(''),
    password = $state(''),
    error = $state(''),
    pending = $state(false)
  async function login(event: SubmitEvent) {
    event.preventDefault()
    pending = true
    error = ''
    try {
      const user = unwrap(await window.school.auth.login({ username, password }))
      password = ''
      onlogin(user)
    } catch (cause) {
      error = message(cause)
      password = ''
    } finally {
      pending = false
    }
  }
</script>

<div class="auth-shell">
  <aside class="auth-aside">
    <div>
      <div class="brand"><img src={schoolnestIcon} width="36" height="36" alt="" />SchoolNest</div>
      <p class="muted">ระบบบริหารจัดการโรงเรียน</p>
    </div>
    <div class="stack">
      <h1>{schoolName}</h1>
      <p class="muted">พื้นที่ทำงานของโรงเรียน<br />เรียบง่าย ปลอดภัย อยู่บนเครื่องของคุณ</p>
    </div>
    <span class="mono muted">LOCAL-FIRST / DESKTOP</span>
  </aside>
  <main class="auth-content">
    <form class="login-form stack" onsubmit={login}>
      <div>
        <h1>เข้าสู่ระบบ</h1>
        <p class="muted">ใช้บัญชีที่ผู้ดูแลโรงเรียนสร้างให้</p>
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}<FormControl
        id="username"
        label="ชื่อผู้ใช้"
        required
        ><TextInput
          id="username"
          required
          autocomplete="username"
          maxlength={64}
          bind:value={username}
          disabled={pending}
        /></FormControl
      ><FormControl id="password" label="รหัสผ่าน" required
        ><TextInput
          id="password"
          type="password"
          required
          autocomplete="current-password"
          maxlength={128}
          bind:value={password}
          disabled={pending}
        /></FormControl
      ><Button type="submit" loading={pending}>เข้าสู่ระบบ</Button>
      <p class="muted">หากลืมรหัสผ่าน โปรดติดต่อผู้ดูแลระบบของโรงเรียน</p>
    </form>
  </main>
</div>
