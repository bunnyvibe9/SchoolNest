<script lang="ts">
  import { onMount } from 'svelte'
  import { permissionCatalog, type PermissionCode, type Scope } from '../../../shared/permissions'
  import type { RoleDetails } from '../../../shared/schemas/user'
  import MonoInput from '../mono/MonoInput.svelte'
  import MonoFormField from '../mono/MonoFormField.svelte'
  import MonoButton from '../mono/MonoButton.svelte'
  import { unwrap, message } from '../../utils/result'
  import { dirty } from '../../stores/navigation'
  let { existing, onsaved }: { existing: RoleDetails | null; onsaved: () => Promise<void> } =
    $props()
  let code = $state(''),
    name = $state(''),
    error = $state(''),
    pending = $state(false),
    grants = $state<Partial<Record<PermissionCode, Scope>>>({})
  const entries = Object.entries(permissionCatalog) as [PermissionCode, string][]
  onMount(() => {
    code = existing?.code ?? ''
    name = existing?.name ?? ''
    grants = Object.fromEntries(existing?.grants.map((grant) => [grant.code, grant.scope]) ?? [])
  })
  async function save(event: SubmitEvent) {
    event.preventDefault()
    pending = true
    error = ''
    try {
      unwrap(
        await window.school.roles.save({
          id: existing?.id,
          code,
          name,
          expectedUpdatedAt: existing?.updatedAt,
          grants: entries.flatMap(([permission]) => {
            const scope = grants[permission]
            return scope ? [{ code: permission, scope }] : []
          }),
        }),
      )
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
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="field-grid">
    <MonoFormField id="role-code" label="รหัสบทบาท" required
      ><MonoInput
        id="role-code"
        required
        disabled={!!existing || pending}
        pattern={'[a-z][a-z0-9_]{2,39}'}
        bind:value={code}
      /></MonoFormField
    ><MonoFormField id="role-name" label="ชื่อบทบาท" required
      ><MonoInput
        id="role-name"
        required
        maxlength={100}
        disabled={pending}
        bind:value={name}
      /></MonoFormField
    >
  </div>
  <fieldset disabled={pending}>
    <legend>สิทธิ์การใช้งาน</legend>
    <div class="permission-list">
      {#each entries as [permission, label] (permission)}<div class="permission-row">
          <label
            ><input
              type="checkbox"
              checked={!!grants[permission]}
              onchange={(event) => {
                if (event.currentTarget.checked) grants[permission] = 'school'
                else delete grants[permission]
                dirty.set(true)
              }}
            />{label}<span class="mono muted">{permission}</span></label
          >{#if grants[permission]}<select
              class="control"
              aria-label={`ขอบเขต ${label}`}
              bind:value={grants[permission]}
              ><option value="school">ทั้งโรงเรียน</option
              >{#if /^(student|academic|attendance|grade)\./.test(permission)}<option
                  value="assigned">ที่ได้รับมอบหมาย</option
                ><option value="own">ของตนเอง</option>{/if}</select
            >{/if}
        </div>{/each}
    </div>
  </fieldset>
  <MonoButton type="submit" loading={pending}>บันทึกบทบาท</MonoButton>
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
  .permission-list {
    max-height: 40vh;
    overflow: auto;
  }
  .permission-row {
    display: grid;
    grid-template-columns: 1fr 160px;
    gap: 16px;
    align-items: center;
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }
  label {
    display: grid;
    grid-template-columns: 20px 1fr;
    gap: 4px;
  }
  label span {
    grid-column: 2;
    font-size: 11px;
  }
  input {
    accent-color: var(--fg);
  }
</style>
