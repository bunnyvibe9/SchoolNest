<!-- MONO desktop: school identity and academic context remain fixed while the permission-scoped workspace scrolls independently. -->
<script lang="ts">
  import { onMount } from 'svelte'
  import type { SessionUser, SystemStatus } from '../shared/types/api'
  import Setup from './pages/Setup.svelte'
  import Login from './pages/Login.svelte'
  import MonoButton from './components/mono/MonoButton.svelte'
  import MonoTopbar from './components/mono/MonoTopbar.svelte'
  import MonoSidebar from './components/mono/MonoSidebar.svelte'
  import MonoCommandPalette from './components/mono/MonoCommandPalette.svelte'
  import MonoEmptyState from './components/mono/MonoEmptyState.svelte'
  import { message, unwrap } from './utils/result'
  import { allowLeave, warnBeforeUnload } from './stores/navigation'
  import { routes } from './routes'
  let status = $state<SystemStatus | null>(null),
    user = $state<SessionUser | null>(null)
  let error = $state(''),
    loading = $state(true),
    palette = $state(false),
    path = $state(window.location.hash.slice(1) || '/settings')
  const available = $derived(routes.filter((route) => user?.permissions.includes(route.permission)))
  const route = $derived(available.find((route) => route.path === path))
  const component = $derived(route?.load())
  async function refreshContext() {
    status = unwrap(await window.school.system.status())
  }
  async function refreshSession() {
    user = unwrap(await window.school.auth.current())
  }
  async function initialize() {
    loading = true
    error = ''
    try {
      if (!window.school) throw new Error('กรุณาเปิดผ่าน Desktop Application ด้วย yarn dev')
      await refreshContext()
      await refreshSession()
    } catch (cause) {
      error = message(cause)
    } finally {
      loading = false
    }
  }
  async function logout() {
    if (!allowLeave()) return
    try {
      unwrap(await window.school.auth.logout())
      user = null
    } catch (cause) {
      error = message(cause)
    }
  }
  function navigate(destination: string) {
    if (!allowLeave()) return
    path = destination
    window.location.hash = destination
  }
  function hashChanged() {
    const next = window.location.hash.slice(1) || '/settings'
    if (next === path) return
    if (allowLeave()) path = next
    else window.location.replace(`#${path}`)
  }
  function linkClicked(event: MouseEvent) {
    if (!(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a[href^="#/"]')
    if (link) {
      event.preventDefault()
      navigate(link.hash.slice(1))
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

<svelte:window
  onkeydown={shortcut}
  onhashchange={hashChanged}
  onclick={linkClicked}
  onbeforeunload={warnBeforeUnload}
/>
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
      if (!routes.some((item) => item.path === path && value.permissions.includes(item.permission)))
        navigate(
          routes.find((item) => value.permissions.includes(item.permission))?.path ?? '/settings',
        )
    }}
  />
{:else}<div class="app-layout">
    <MonoTopbar
      schoolName={status.schoolName ?? ''}
      context={`${status.academicYear ?? '—'} / ${status.semester ?? '—'}`}
      ><span class="mono">{user.username}</span><MonoButton
        variant="ghost"
        onclick={() => (palette = true)}
        aria-label="ค้นหาคำสั่ง">⌕</MonoButton
      ><MonoButton variant="ghost" onclick={logout}>ออกจากระบบ</MonoButton></MonoTopbar
    ><MonoSidebar
      current={path}
      items={available.map((item) => ({ href: item.path, label: item.label }))}
    />
    <main class="main-content">
      {#if error}<p role="alert" class="error">{error}</p>{/if}{#if component}{#await component}<p
            role="status"
          >
            กำลังเปิดหน้า…
          </p>{:then module}{#key path}<module.default
              canEdit={user.permissions.includes(
                route && 'manage' in route ? route.manage : 'school.manage',
              )}
              academicKind={route && 'academicKind' in route ? route.academicKind : undefined}
              teachersOnly={route && 'teachersOnly' in route ? route.teachersOnly : false}
              onchange={refreshContext}
              onSessionChange={refreshSession}
            />{/key}{:catch}<p class="error" role="alert">
            เปิดหน้าไม่สำเร็จ กรุณาเข้าสู่ระบบใหม่
          </p>{/await}{:else}<MonoEmptyState
          title="ไม่มีสิทธิ์เข้าถึงหน้านี้"
          description="เลือกเมนูที่คุณมีสิทธิ์ หรือขอให้ผู้ดูแลระบบกำหนดสิทธิ์เพิ่มเติม"
        />{/if}
    </main>
  </div>
  <MonoCommandPalette
    bind:open={palette}
    commands={[
      ...available.map((item) => ({ label: item.label, run: () => navigate(item.path) })),
      {
        label: 'ออกจากระบบ',
        run: () => {
          void logout()
        },
      },
    ]}
  />{/if}
