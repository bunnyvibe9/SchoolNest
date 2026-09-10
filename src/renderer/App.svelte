<!-- THESIS: a local school ledger, not a decorative dashboard. OWN-WORLD: square grayscale controls and readable Thai system type. STORY: configure a school, authenticate, operate. FIRST VIEWPORT: SCHOOL/ identity at left and one focused setup/login form at right. FORM: the user's pinned desktop MONO direction. -->
<script lang="ts">
  import { onMount } from 'svelte'
  import type { SessionUser, SystemStatus } from '../shared/types/api'
  import Setup from './pages/Setup.svelte'
  import Login from './pages/Login.svelte'
  import MonoButton from './components/mono/MonoButton.svelte'
  import MonoTopbar from './components/mono/MonoTopbar.svelte'
  import MonoSidebar from './components/mono/MonoSidebar.svelte'
  import MonoCommandPalette from './components/mono/MonoCommandPalette.svelte'
  import MonoCard from './components/mono/MonoCard.svelte'
  import { message, unwrap } from './utils/result'
  let status = $state<SystemStatus | null>(null)
  let user = $state<SessionUser | null>(null)
  let error = $state(''),
    loading = $state(true),
    palette = $state(false)
  async function initialize() {
    loading = true
    error = ''
    try {
      if (!window.school) throw new Error('กรุณาเปิดผ่าน Desktop Application ด้วย yarn dev')
      status = unwrap(await window.school.system.status())
      user = unwrap(await window.school.auth.current())
    } catch (cause) {
      error = message(cause)
    } finally {
      loading = false
    }
  }
  async function logout() {
    try {
      unwrap(await window.school.auth.logout())
      user = null
    } catch (cause) {
      error = message(cause)
    }
  }
  function shortcut(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && user) {
      event.preventDefault()
      palette = !palette
    }
  }
  onMount(() => {
    void initialize()
  })
</script>

<svelte:window onkeydown={shortcut} />
{#if loading}<main class="auth-content" aria-busy="true">
    <p role="status">กำลังเปิดฐานข้อมูลโรงเรียน…</p>
  </main>
{:else if !status}<main class="auth-content">
    <div class="stack">
      <h1>เปิดระบบไม่สำเร็จ</h1>
      <p class="error" role="alert">{error}</p>
      <MonoButton onclick={initialize}>ลองอีกครั้ง</MonoButton>
    </div>
  </main>
{:else if !status.initialized}<Setup oncomplete={initialize} />
{:else if !user}<Login
    schoolName={status.schoolName ?? 'School Manager'}
    onlogin={(value) => {
      user = value
      error = ''
    }}
  />
{:else}<div class="app-layout">
    <MonoTopbar
      schoolName={status.schoolName ?? ''}
      context={`${status.academicYear ?? '—'} / ${status.semester ?? '—'}`}
      ><span class="mono">{user.username}</span><MonoButton variant="ghost" onclick={logout}
        >ออกจากระบบ</MonoButton
      ></MonoTopbar
    ><MonoSidebar current="/settings" items={[{ href: '/settings', label: 'โรงเรียน' }]} />
    <main class="main-content">
      <div class="page-header">
        <div>
          <p class="mono muted">WORKSPACE</p>
          <h1>โรงเรียน</h1>
        </div>
        <MonoButton variant="secondary" onclick={() => (palette = true)}
          >ไปที่… <span class="mono">⌘ K</span></MonoButton
        >
      </div>
      {#if error}<p role="alert" class="error">{error}</p>{/if}
      <div class="stack">
        <MonoCard title={status.schoolName ?? ''}
          ><div class="row between">
            <p>ปีการศึกษา {status.academicYear} · {status.semester}</p>
            <span class="mono muted">v{status.version}</span>
          </div></MonoCard
        >
        <p class="muted">เข้าสู่ระบบในพื้นที่ทำงานของโรงเรียนแล้ว</p>
      </div>
    </main>
  </div>
  <MonoCommandPalette
    bind:open={palette}
    commands={[
      {
        label: 'ออกจากระบบ',
        run: () => {
          void logout()
        },
      },
    ]}
  />{/if}
