<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { Page, RoleDetails, UserSummary } from '../../shared/schemas/user'
  import Button from '../components/ui/Button.svelte'
  import ActionMenu from '../components/ui/ActionMenu.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import SearchInput from '../components/ui/SearchInput.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import Badge from '../components/ui/Badge.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import Toast from '../components/ui/Toast.svelte'
  import UserEditor from '../components/shared/UserEditor.svelte'
  import PasswordForm from '../components/shared/PasswordForm.svelte'
  import { unwrap, message } from '../utils/result'
  import { allowLeave, dirty } from '../stores/navigation'
  let { onSessionChange }: { onSessionChange: () => Promise<void> } = $props()
  let result = $state<Page<UserSummary>>({ items: [], total: 0, page: 1, pageSize: 25 }),
    roles = $state<RoleDetails[]>([])
  let search = $state(''),
    pending = $state(true),
    error = $state(''),
    toast = $state(''),
    editor = $state(false),
    reset = $state(false),
    selected = $state<UserSummary | null>(null)
  let request = 0
  async function load(page = 1) {
    const current = ++request
    pending = true
    error = ''
    try {
      const [users, available] = await Promise.all([
        window.school.users.findAll({ page, pageSize: 25, search }),
        window.school.roles.findAll(),
      ])
      if (current !== request) return
      result = unwrap(users)
      roles = unwrap(available)
    } catch (cause) {
      if (current === request) error = message(cause)
    } finally {
      if (current === request) pending = false
    }
  }
  async function saved() {
    editor = false
    reset = false
    dirty.set(false)
    toast = 'บันทึกการเปลี่ยนแปลงแล้ว'
    await onSessionChange()
    await load(result.page)
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    request++
    dirty.set(false)
  })
</script>

<div class="page-header">
  <div>
    <h1>ผู้ใช้งาน <span class="muted">{result.total}</span></h1>
    <p class="muted">จัดการบัญชี บทบาท และประวัติบุคลากรที่เชื่อมโยง</p>
  </div>
  <Button
    onclick={() => {
      selected = null
      editor = true
    }}>เพิ่มผู้ใช้</Button
  >
</div>
<div class="stack">
  <form
    class="row"
    onsubmit={(event) => {
      event.preventDefault()
      void load()
    }}
  >
    <SearchInput bind:value={search} placeholder="ค้นหาชื่อผู้ใช้…" /><Button
      variant="default"
      type="submit"
      disabled={pending}>ค้นหา</Button
    >
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}<DataTable
    caption="บัญชีผู้ใช้งาน"
    columns={['ชื่อผู้ใช้', 'บทบาท', 'สถานะ', 'เข้าสู่ระบบล่าสุด', 'จัดการ']}
    rows={result.items}
    loading={pending}
    >{#snippet row(user)}<td class="mono">{user.username}</td><td
        >{user.roleIds.map((id) => roles.find((role) => role.id === id)?.name ?? '—').join(', ') ||
          'ยังไม่มีสิทธิ์'}</td
      ><td
        ><Badge
          tone={user.active ? 'success' : 'neutral'}
          label={user.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
        /></td
      ><td class="muted"
        >{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('th-TH') : '—'}</td
      ><td
        ><ActionMenu
          label={`การดำเนินการสำหรับ ${user.username}`}
          actions={[
            {
              label: 'แก้ไข',
              run: () => {
                selected = user
                editor = true
              },
            },
            {
              label: 'เปลี่ยนรหัสผ่าน',
              run: () => {
                selected = user
                reset = true
              },
            },
          ]}
        /></td
      >{/snippet}</DataTable
  ><Pagination
    page={result.page}
    pageSize={result.pageSize}
    total={result.total}
    onchange={(page) => {
      void load(page)
    }}
  />
</div>
<Dialog bind:open={editor} title={selected ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้'} beforeClose={allowLeave}
  >{#if editor}<UserEditor existing={selected} {roles} onsaved={saved} />{/if}</Dialog
><Dialog bind:open={reset} title="เปลี่ยนรหัสผ่าน"
  >{#if reset && selected}<PasswordForm userId={selected.id} onsaved={saved} />{/if}</Dialog
><Toast message={toast} onclose={() => (toast = '')} />
