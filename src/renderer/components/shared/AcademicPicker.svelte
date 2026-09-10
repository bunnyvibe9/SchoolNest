<script lang="ts">
  import { untrack, onDestroy } from 'svelte'
  import type { AcademicKind, AcademicReference } from '../../../shared/schemas/academic'
  import Button from '../ui/Button.svelte'
  import { message, unwrap } from '../../utils/result'
  let {
    kind,
    id,
    label,
    value = '',
    onchange,
    onresolve,
    parentId,
    teachersOnly = false,
    includeInactive = false,
    required = false,
    disabled = false,
  }: {
    kind: AcademicKind
    id: string
    label: string
    value?: string
    onchange: (id: string) => void
    onresolve?: (row: AcademicReference) => void
    parentId?: string
    teachersOnly?: boolean
    includeInactive?: boolean
    required?: boolean
    disabled?: boolean
  } = $props()
  let options = $state<AcademicReference[]>([]),
    selected = $state<AcademicReference | null>(null),
    search = $state(''),
    page = $state(1),
    total = $state(0),
    loading = $state(false),
    error = $state('')
  let request = 0,
    alive = true
  async function load(target = 1, parent = parentId) {
    const current = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.academics.references({
          kind,
          page: target,
          pageSize: 25,
          search,
          active: includeInactive ? undefined : true,
          parentId: parent || undefined,
          teachersOnly,
        }),
      )
      if (current !== request || !alive) return
      options = result.items
      page = result.page
      total = result.total
    } catch (cause) {
      if (current === request && alive) error = message(cause)
    } finally {
      if (current === request && alive) loading = false
    }
  }
  $effect(() => {
    const parent = parentId
    untrack(() => {
      void load(1, parent)
    })
  })
  $effect(() => {
    const current = value
    if (!current) {
      selected = null
      return
    }
    untrack(() => {
      void window.school.academics
        .reference(kind, current)
        .then((result) => {
          if (!alive || value !== current) return
          selected = unwrap(result)
          onresolve?.(selected)
        })
        .catch((cause: unknown) => {
          if (alive && value === current) error = message(cause)
        })
    })
  })
  onDestroy(() => {
    alive = false
    request++
  })
</script>

<div class="picker">
  {#if total > 25 || search}<div class="row">
      <input
        class="control"
        aria-label={`ค้นหา ${label}`}
        placeholder="พิมพ์ชื่อหรือรหัส"
        bind:value={search}
        {disabled}
        onkeydown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void load()
          }
        }}
      /><Button variant="default" disabled={disabled || loading} onclick={() => load()}
        >ค้นหา</Button
      >
    </div>{/if}
  <select
    class="control"
    {id}
    aria-label={label}
    {required}
    {disabled}
    {value}
    onchange={(event) => {
      const id = event.currentTarget.value
      onchange(id)
      const row = options.find((row) => row.id === id)
      if (row) onresolve?.(row)
    }}
    ><option value="">— เลือก{label} —</option
    >{#if selected && !options.some((row) => row.id === selected?.id)}<option value={selected.id}
        >{selected.label}</option
      >{/if}{#each options as option (option.id)}<option value={option.id}>{option.label}</option
      >{/each}</select
  >{#if loading}<span class="muted" role="status">กำลังค้นหา…</span>{/if}{#if error}<span
      role="alert">{error}</span
    >{/if}{#if total > 25}<div class="row">
      <Button
        variant="invisible"
        disabled={disabled || loading || page === 1}
        onclick={() => load(page - 1)}>ก่อนหน้า</Button
      ><span class="muted">{page} / {Math.ceil(total / 25)}</span><Button
        variant="invisible"
        disabled={disabled || loading || page * 25 >= total}
        onclick={() => load(page + 1)}>ถัดไป</Button
      >
    </div>{/if}
</div>

<style>
  .picker {
    display: grid;
    gap: 8px;
  }
  .row {
    gap: 8px;
  }
  .row input {
    min-width: 0;
  }
  .row :global(button) {
    flex-shrink: 0;
  }
</style>
