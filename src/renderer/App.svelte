<!-- Primer-inspired desktop: compact neutral chrome, dense bordered records, semantic status colors. Business behavior is unchanged. -->
<script lang="ts">
  import Avatar from './components/ui/Avatar.svelte'
  import ThemeSelect from './components/ui/ThemeSelect.svelte'
  import Icon from './components/ui/Icon.svelte'
  import ActionMenu from './components/ui/ActionMenu.svelte'
  import { onMount } from 'svelte'
  import type { SessionUser, SystemStatus } from '../shared/types/api'
  import Setup from './pages/Setup.svelte'
  import Login from './pages/Login.svelte'
  import Button from './components/ui/Button.svelte'
  import TopBar from './components/ui/TopBar.svelte'
  import SideNav from './components/ui/SideNav.svelte'
  import CommandPalette from './components/ui/CommandPalette.svelte'
  import EmptyState from './components/ui/EmptyState.svelte'
  import { message, unwrap } from './utils/result'
  import { allowLeave, warnBeforeUnload } from './stores/navigation'
  import { routes, routeAllowed } from './routes'
  let status = $state<SystemStatus | null>(null),
    user = $state<SessionUser | null>(null)
  let error = $state(''),
    loading = $state(true),
    palette = $state(false),
    path = $state(window.location.hash.slice(1) || '/settings')
  const available = $derived(
    routes.filter((route) => user && routeAllowed(route, user.permissions)),
  )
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
{#if !user}<div class="appearance"><ThemeSelect /></div>{/if}
{#if loading}<main class="auth-content" aria-busy="true">
    <p role="status">กำลังเปิดฐานข้อมูลโรงเรียน…</p>
  </main>
{:else if !status}<main class="auth-content">
    <div class="stack">
      <h1>เปิดระบบไม่สำเร็จ</h1>
      <p class="error" role="alert">{error}</p>
      <Button onclick={initialize}>ลองอีกครั้ง</Button>
    </div>
  </main>
{:else if !status.initialized}<Setup oncomplete={initialize} />
{:else if !user}<Login
    schoolName={status.schoolName ?? 'School Manager'}
    onlogin={(value) => {
      user = value
      error = ''
      if (!routes.some((item) => item.path === path && routeAllowed(item, value.permissions)))
        navigate(routes.find((item) => routeAllowed(item, value.permissions))?.path ?? '/settings')
    }}
  />
{:else}<div class="app-layout">
    <TopBar
      schoolName={status.schoolName ?? ''}
      context={`${status.academicYear ?? '—'} / ${status.semester ?? '—'}`}
      >{#key user.id}<ThemeSelect userId={user.id} />{/key}<Button
        variant="invisible"
        onclick={() => (palette = true)}
        aria-label="ค้นหาคำสั่ง"><Icon name="search" /> ค้นหา</Button
      ><Avatar name={user.username} /><span>{user.username}</span><ActionMenu
        label="เมนูผู้ใช้"
        actions={[
          {
            label: 'ออกจากระบบ',
            run: () => {
              void logout()
            },
          },
        ]}
      /></TopBar
    ><SideNav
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
          </p>{/await}{:else}<EmptyState
          title="ไม่มีสิทธิ์เข้าถึงหน้านี้"
          description="เลือกเมนูที่คุณมีสิทธิ์ หรือขอให้ผู้ดูแลระบบกำหนดสิทธิ์เพิ่มเติม"
        />{/if}
    </main>
  </div>
  <CommandPalette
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

<style>
  .appearance {
    position: absolute;
    right: 16px;
    top: 12px;
    z-index: 10;
  }
</style>
