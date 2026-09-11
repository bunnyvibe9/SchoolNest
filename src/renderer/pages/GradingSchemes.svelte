<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import {
    gradingSaveSchema,
    type GradingSaveInput,
    type GradingItem,
  } from '../../shared/schemas/grading'
  import Button from '../components/ui/Button.svelte'
  import DataTable from '../components/ui/DataTable.svelte'
  import Pagination from '../components/ui/Pagination.svelte'
  import { dirty, allowLeave } from '../stores/navigation'
  import { unwrap, message } from '../utils/result'
  let { canEdit = false }: { canEdit?: boolean } = $props()
  let rows = $state<GradingItem[]>([]),
    total = $state(0),
    page = $state(1),
    search = $state(''),
    status = $state(''),
    busy = $state(false),
    error = $state(''),
    draft = $state<GradingSaveInput | null>(null),
    locked = $state(false)
  let alive = true,
    request = 0
  async function load(target = page) {
    const version = ++request
    busy = true
    error = ''
    try {
      const result = unwrap(
        await window.school.grading.list({
          page: target,
          pageSize: 25,
          search,
          ...(status ? { active: status === 'active' } : {}),
        }),
      )
      if (alive && version === request) {
        rows = result.items
        total = result.total
        page = target
      }
    } catch (cause) {
      if (alive && version === request) error = message(cause)
    } finally {
      if (alive && version === request) busy = false
    }
  }
  function create() {
    error = ''
    locked = false
    draft = {
      name: '',
      description: '',
      active: true,
      ranges: [{ minScore: '0', maxScore: '100', grade: '', gradePoint: '0' }],
    }
    dirty.set(false)
  }
  async function edit(id: string, copy = false) {
    busy = true
    error = ''
    try {
      const result = unwrap(await window.school.grading.get(id))
      if (alive) {
        draft = {
          ...(copy ? {} : { id: result.id, expectedUpdatedAt: result.updatedAt }),
          name: copy ? `${result.name.slice(0, 190)} (สำเนา)` : result.name,
          description: result.description,
          active: copy ? true : result.active,
          ranges: result.ranges,
        }
        locked = !copy && result.locked
        dirty.set(copy)
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (!draft || busy || locked || !canEdit) return
    const parsed = gradingSaveSchema.safeParse(draft)
    if (!parsed.success) {
      error = parsed.error.issues.map((issue) => issue.message).join(' · ')
      return
    }
    busy = true
    error = ''
    try {
      unwrap(await window.school.grading.save(parsed.data))
      if (alive) {
        dirty.set(false)
        draft = null
        await load()
      }
    } catch (cause) {
      if (alive) error = message(cause)
    } finally {
      busy = false
    }
  }
  onMount(() => {
    void load()
  })
  onDestroy(() => {
    alive = false
    request++
    dirty.set(false)
  })
</script>

<div class="page-header">
  <div>
    <h1>เกณฑ์การให้เกรด</h1>
    <p class="muted">เกณฑ์ส่วนกลางสำหรับรายวิชา · ผลการเรียนที่สรุปแล้วเก็บเกณฑ์เดิมไว้เสมอ</p>
  </div>
  {#if draft}<Button
      variant="default"
      disabled={busy}
      onclick={() => {
        if (allowLeave()) {
          draft = null
          void load()
        }
      }}>กลับรายการเกณฑ์</Button
    >{:else}<Button disabled={busy} onclick={create}>เพิ่มเกณฑ์</Button>{/if}
</div>
{#if draft}
  <form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
    {#if locked}<p role="status">
        เกณฑ์นี้มีผลการเรียนที่สรุปแล้ว ไม่สามารถแก้ไขได้ ให้สร้างสำเนาจากรายการเกณฑ์
        หรือเปิดแก้ไขผลการเรียนทุกรายวิชาที่ใช้เกณฑ์นี้ก่อน
      </p>{:else if draft.id}<p class="muted">
        การแก้ไขมีผลต่อทุกรายวิชาที่ยังไม่สรุปผลและใช้เกณฑ์นี้
      </p>{/if}
    <fieldset disabled={busy || locked || !canEdit} class="stack">
      <label
        >ชื่อเกณฑ์<input class="control" required maxlength="200" bind:value={draft.name} /></label
      >
      <label
        >รายละเอียด<textarea
          class="control"
          maxlength="1000"
          rows="2"
          bind:value={draft.description}
        ></textarea></label
      >
      <p class="muted">
        กำหนด 1–30 ช่วง ครบ 0–100 ไม่มีช่องว่างหรือช่วงทับซ้อน รวมขอบล่าง ไม่รวมขอบบน ยกเว้น 100 ·
        ทศนิยมไม่เกิน 2 ตำแหน่ง
      </p>
      <div class="ranges">
        <table>
          <caption class="sr-only">ช่วงคะแนน</caption><thead
            ><tr
              ><th>ตั้งแต่ (%)</th><th>น้อยกว่า (%)</th><th>เกรด</th><th>ค่าระดับ</th><th>จัดการ</th
              ></tr
            ></thead
          ><tbody
            >{#each draft.ranges as range, index (index)}<tr
                ><td
                  ><input
                    class="control"
                    aria-label={`ขอบล่าง ${index + 1}`}
                    type="text"
                    inputmode="decimal"
                    required
                    maxlength="7"
                    bind:value={range.minScore}
                  /></td
                ><td
                  ><input
                    class="control"
                    aria-label={`ขอบบน ${index + 1}`}
                    type="text"
                    inputmode="decimal"
                    required
                    maxlength="7"
                    bind:value={range.maxScore}
                  /></td
                ><td
                  ><input
                    class="control"
                    aria-label={`เกรด ${index + 1}`}
                    required
                    maxlength="20"
                    bind:value={range.grade}
                  /></td
                ><td
                  ><input
                    class="control"
                    aria-label={`ค่าระดับ ${index + 1}`}
                    type="text"
                    inputmode="decimal"
                    required
                    maxlength="7"
                    bind:value={range.gradePoint}
                  /></td
                ><td
                  ><Button
                    variant="invisible"
                    aria-label={`ลบช่วง ${index + 1}`}
                    disabled={draft.ranges.length === 1}
                    onclick={() => {
                      draft!.ranges.splice(index, 1)
                      dirty.set(true)
                    }}>ลบช่วง</Button
                  ></td
                ></tr
              >{/each}</tbody
          >
        </table>
      </div>
      <div>
        <Button
          variant="default"
          disabled={draft.ranges.length >= 30}
          onclick={() => {
            draft!.ranges.push({ minScore: '', maxScore: '', grade: '', gradePoint: '' })
            dirty.set(true)
          }}>เพิ่มช่วงคะแนน</Button
        >
      </div>
      <label class="row"><input type="checkbox" bind:checked={draft.active} />เปิดใช้งานเกณฑ์</label
      >
    </fieldset>
    {#if !locked}<div><Button type="submit" disabled={busy}>บันทึกเกณฑ์</Button></div>{/if}
  </form>
{:else}
  <form
    class="toolbar"
    onsubmit={(event) => {
      event.preventDefault()
      void load(1)
    }}
  >
    <input
      class="control"
      aria-label="ค้นหาเกณฑ์"
      placeholder="ค้นหาชื่อหรือรายละเอียด"
      bind:value={search}
    /><select
      class="control"
      aria-label="สถานะเกณฑ์"
      bind:value={status}
      disabled={busy}
      onchange={() => load(1)}
      ><option value="">ทุกสถานะ</option><option value="active">เปิดใช้งาน</option><option
        value="inactive">ปิดใช้งาน</option
      ></select
    ><Button type="submit" variant="default" disabled={busy}>ค้นหา</Button>
  </form>
  <DataTable
    caption="เกณฑ์การให้เกรด"
    columns={['ชื่อเกณฑ์', 'รายละเอียด', 'สถานะ', 'จัดการ']}
    {rows}
    >{#snippet row(item)}<td>{item.name}</td><td>{item.description || '—'}</td><td
        >{item.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</td
      ><td
        ><div class="row">
          <Button
            variant="invisible"
            disabled={busy}
            aria-label={`แก้ไข ${item.name}`}
            onclick={() => edit(item.id)}>ดู / แก้ไข</Button
          ><Button
            variant="invisible"
            disabled={busy}
            aria-label={`สำเนา ${item.name}`}
            onclick={() => edit(item.id, true)}>สร้างสำเนา</Button
          >
        </div></td
      >{/snippet}</DataTable
  >
  <Pagination
    {page}
    {total}
    pageSize={25}
    onchange={(target) => {
      if (!busy) void load(target)
    }}
  />
{/if}
{#if busy}<p role="status">กำลังทำรายการ…</p>{/if}{#if error}<p role="alert" class="error">
    {error}
  </p>{/if}

<style>
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  label {
    display: grid;
    gap: 6px;
  }
  .ranges {
    overflow: auto;
  }
  .ranges table {
    width: 100%;
    border-collapse: collapse;
  }
  .ranges th,
  .ranges td {
    padding: 8px;
    text-align: left;
    border-bottom: 1px solid var(--border-muted);
  }
  .ranges input {
    width: 100%;
    min-width: 90px;
  }
</style>
