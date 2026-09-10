<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import type { RoleDetails } from '../../shared/schemas/user'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Dialog from '../components/ui/Dialog.svelte'
  import Toast from '../components/ui/Toast.svelte'
  import RoleEditor from '../components/shared/RoleEditor.svelte'
  import { allowLeave, dirty } from '../stores/navigation'
  import { unwrap, message } from '../utils/result'
  let { onSessionChange }: { onSessionChange: () => Promise<void> } = $props()
  let roles = $state<RoleDetails[]>([]),
    selected = $state<RoleDetails | null>(null),
    open = $state(false),
    pending = $state(true),
    error = $state(''),
    toast = $state('')
  async function load() {
    pending = true
    error = ''
    try {
      roles = unwrap(await window.school.roles.findAll())
    } catch (cause) {
      error = message(cause)
    } finally {
      pending = false
    }
  }
  async function saved() {
    open = false
    toast = 'บันทึกบทบาทแล้ว'
    await onSessionChange()
    await load()
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => dirty.set(false))
</script>

<div class="page-header">
  <div>
    <h1>บทบาทและสิทธิ์</h1>
    <p class="muted">กำหนดบทบาทและขอบเขตการเข้าถึงข้อมูล</p>
  </div>
  <Button
    onclick={() => {
      selected = null
      open = true
    }}>เพิ่มบทบาท</Button
  >
</div>
<div class="stack">
  {#if error}<p class="error" role="alert">{error}</p>
    <Button onclick={load}>ลองอีกครั้ง</Button>{/if}<DataTable
    caption="บทบาทและสิทธิ์"
    columns={['รหัส', 'ชื่อบทบาท', 'จำนวนสิทธิ์', 'จัดการ']}
    rows={roles}
    loading={pending}
    >{#snippet row(role)}<td class="mono">{role.code}</td><td>{role.name}</td><td class="mono"
        >{role.grants.length}</td
      ><td
        >{#if role.code === 'super_admin'}<span class="muted">สิทธิ์ระบบ · แก้ไขไม่ได้</span
          >{:else}<Button
            variant="invisible"
            onclick={() => {
              selected = role
              open = true
            }}>แก้ไขสิทธิ์</Button
          >{/if}</td
      >{/snippet}</DataTable
  >
</div>
<Dialog bind:open title={selected ? 'แก้ไขบทบาท' : 'เพิ่มบทบาท'} beforeClose={allowLeave}
  >{#if open}<RoleEditor existing={selected} onsaved={saved} />{/if}</Dialog
><Toast message={toast} onclose={() => (toast = '')} />
