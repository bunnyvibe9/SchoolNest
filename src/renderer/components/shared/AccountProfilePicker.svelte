<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import Button from '../ui/Button.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import { unwrap, message } from '../../utils/result'
  let {
    kind,
    value = '',
    onchange,
    disabled = false,
  }: {
    kind: 'student' | 'guardian'
    value?: string
    onchange: (id: string) => void
    disabled?: boolean
  } = $props()
  let rows = $state<{ id: string; label: string }[]>([]),
    selected = $state<{ id: string; label: string } | null>(null),
    search = $state(''),
    page = $state(1),
    total = $state(0),
    loading = $state(false),
    error = $state('')
  let request = 0,
    alive = true
  const label = $derived(kind === 'student' ? 'ประวัตินักเรียน' : 'ประวัติผู้ปกครอง')
  async function load(target = 1) {
    const version = ++request
    loading = true
    error = ''
    try {
      const result = unwrap(
        await window.school.users.profileReferences({ kind, search, page: target, pageSize: 25 }),
      )
      if (!alive || version !== request) return
      rows = result.items
      total = result.total
      page = target
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) loading = false
    }
  }
  onMount(() => {
    void load()
    const initial = value
    if (initial)
      void window.school.users
        .profileReferences({ kind, id: initial, search: '', page: 1, pageSize: 1 })
        .then((result) => {
          if (alive && value === initial) selected = unwrap(result).items[0] ?? null
        })
        .catch((cause) => {
          if (alive) error = message(cause)
        })
  })
  onDestroy(() => {
    alive = false
    request++
  })
</script>

<FormControl id="account-profile" {label}>
  <div class="stack">
    <div class="row">
      <input
        class="control"
        aria-label={`ค้นหา${label}`}
        placeholder={kind === 'student' ? 'ค้นหาชื่อหรือรหัสนักเรียน' : 'ค้นหาชื่อผู้ปกครอง'}
        bind:value={search}
        disabled={disabled || loading}
        onkeydown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void load()
          }
        }}
      /><Button variant="default" disabled={disabled || loading} onclick={() => load()}
        >ค้นหา</Button
      >
    </div>
    <select
      id="account-profile"
      class="control"
      aria-label={label}
      {value}
      {disabled}
      onchange={(event) => {
        selected = rows.find((row) => row.id === event.currentTarget.value) ?? null
        onchange(event.currentTarget.value)
      }}
      ><option value="">ไม่ผูกประวัติ</option
      >{#if selected && !rows.some((row) => row.id === selected?.id)}<option value={selected.id}
          >{selected.label}</option
        >{/if}{#each rows as row (row.id)}<option value={row.id}>{row.label}</option>{/each}</select
    >
    {#if total > 25}<div class="row">
        <Button
          variant="default"
          disabled={disabled || loading || page === 1}
          onclick={() => load(page - 1)}>ก่อนหน้า</Button
        ><span>{page} / {Math.ceil(total / 25)}</span><Button
          variant="default"
          disabled={disabled || loading || page * 25 >= total}
          onclick={() => load(page + 1)}>ถัดไป</Button
        >
      </div>{/if}
    {#if loading}<p role="status" class="muted">กำลังค้นหา…</p>{/if}{#if error}<p
        class="error"
        role="alert"
      >
        {error}
      </p>{/if}
  </div>
</FormControl>
