<script lang="ts">
  import { untrack } from 'svelte'
  import type {
    StudentData,
    StudentDetails,
    StudentSaveInput,
  } from '../../../shared/schemas/student'
  import Button from '../ui/Button.svelte'
  import TextInput from '../ui/TextInput.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import Checkbox from '../ui/Checkbox.svelte'
  import { dirty } from '../../stores/navigation'
  import { unwrap, message } from '../../utils/result'
  let {
    existing,
    onsaved,
    oncancel,
    canArchive = false,
    saving = $bindable(false),
  }: {
    existing: StudentDetails | null
    onsaved: (student: StudentDetails) => Promise<void>
    oncancel: () => void
    canArchive?: boolean
    saving?: boolean
  } = $props()
  let data = $state<StudentData>(
    untrack(() =>
      existing
        ? structuredClone($state.snapshot(existing.data))
        : {
            studentCode: '',
            prefix: '',
            firstName: '',
            lastName: '',
            firstNameEn: '',
            lastNameEn: '',
            nickname: '',
            nationalId: '',
            birthDate: null,
            gender: 'unspecified',
            phone: '',
            email: '',
            address: '',
            admissionDate: null,
            status: 'studying',
            active: true,
          },
    ),
  )
  let guardians = $state<(StudentSaveInput['guardians'][number] & { label?: string })[]>(
    untrack(
      () =>
        existing?.guardians.map((g) => ({
          guardianId: g.id,
          label: `${g.firstName} ${g.lastName}`,
          relationship: g.relationship,
          isPrimary: g.isPrimary,
        })) ?? [],
    ),
  )
  let error = $state(''),
    guardianSearch = $state(''),
    guardianPage = $state(1),
    guardianTotal = $state(0),
    available = $state<{ id: string; label: string }[]>([]),
    chosen = $state(''),
    searching = $state(false)
  const fields = [
    { key: 'studentCode', label: 'รหัสนักเรียน', required: true },
    { key: 'prefix', label: 'คำนำหน้า' },
    { key: 'firstName', label: 'ชื่อ', required: true },
    { key: 'lastName', label: 'นามสกุล', required: true },
    { key: 'firstNameEn', label: 'ชื่อภาษาอังกฤษ' },
    { key: 'lastNameEn', label: 'นามสกุลภาษาอังกฤษ' },
    { key: 'nickname', label: 'ชื่อเล่น' },
    { key: 'nationalId', label: 'เลขประจำตัวประชาชน' },
    { key: 'phone', label: 'โทรศัพท์' },
    { key: 'email', label: 'อีเมล' },
  ] as const
  const guardianFields = [
    { key: 'firstName', label: 'ชื่อผู้ปกครอง' },
    { key: 'lastName', label: 'นามสกุลผู้ปกครอง' },
    { key: 'phone', label: 'โทรศัพท์ผู้ปกครอง' },
    { key: 'email', label: 'อีเมลผู้ปกครอง' },
    { key: 'occupation', label: 'อาชีพผู้ปกครอง' },
    { key: 'address', label: 'ที่อยู่ผู้ปกครอง' },
  ] as const
  async function searchGuardians(page = 1) {
    searching = true
    try {
      const result = unwrap(
        await window.school.students.guardianReferences({
          page,
          pageSize: 25,
          search: guardianSearch,
        }),
      )
      available = result.items
      guardianTotal = result.total
      guardianPage = page
      chosen = ''
    } catch (cause) {
      error = message(cause)
    } finally {
      searching = false
    }
  }
  function addGuardian() {
    guardians.push({
      data: { firstName: '', lastName: '', phone: '', email: '', address: '', occupation: '' },
      relationship: 'ผู้ปกครอง',
      isPrimary: guardians.length === 0,
    })
    dirty.set(true)
  }
  function linkGuardian() {
    const person = available.find((g) => g.id === chosen)
    if (!person || guardians.some((g) => g.guardianId === person.id)) return
    guardians.push({
      guardianId: person.id,
      label: person.label,
      relationship: 'ผู้ปกครอง',
      isPrimary: guardians.length === 0,
    })
    dirty.set(true)
  }
  function remove(index: number) {
    guardians = guardians.filter((_, i) => i !== index)
    if (guardians.length && !guardians.some((g) => g.isPrimary)) guardians[0]!.isPrimary = true
    dirty.set(true)
  }
  async function save(event: SubmitEvent) {
    event.preventDefault()
    error = ''
    saving = true
    try {
      const input: StudentSaveInput = {
        id: existing?.id,
        expectedUpdatedAt: existing?.updatedAt,
        data: $state.snapshot(data),
        guardians: guardians.map(({ guardianId, data, relationship, isPrimary }) => ({
          guardianId,
          data,
          relationship,
          isPrimary,
        })),
      }
      const result = unwrap(await window.school.students.save($state.snapshot(input)))
      dirty.set(false)
      await onsaved(result)
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
</script>

<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <fieldset disabled={saving} class="stack">
    <div class="field-grid">
      {#each fields as field (field.key)}<FormControl
          id={`student-${field.key}`}
          label={field.label}
          required={'required' in field && field.required}
          ><TextInput
            id={`student-${field.key}`}
            bind:value={data[field.key]}
            required={'required' in field && field.required}
            type={field.key === 'email' ? 'email' : 'text'}
            maxlength={field.key === 'nationalId' ? 13 : 200}
          /></FormControl
        >{/each}
      <FormControl id="student-birth" label="วันเกิด"
        ><input
          class="control"
          id="student-birth"
          type="date"
          value={data.birthDate ?? ''}
          onchange={(e) => (data.birthDate = e.currentTarget.value || null)}
        /></FormControl
      >
      <FormControl id="student-admission" label="วันรับเข้า"
        ><input
          class="control"
          id="student-admission"
          type="date"
          value={data.admissionDate ?? ''}
          onchange={(e) => (data.admissionDate = e.currentTarget.value || null)}
        /></FormControl
      >
      <FormControl id="student-gender" label="เพศ"
        ><select class="control" id="student-gender" bind:value={data.gender}
          ><option value="unspecified">ไม่ระบุ</option><option value="male">ชาย</option><option
            value="female">หญิง</option
          ></select
        ></FormControl
      >
      <FormControl id="student-status" label="สถานะนักเรียน"
        ><select class="control" id="student-status" bind:value={data.status}
          ><option value="studying">กำลังศึกษา</option><option value="graduated">จบการศึกษา</option
          ><option value="transferred">ย้ายออก</option><option value="withdrawn">ลาออก</option
          ><option value="suspended">พักการเรียน</option></select
        ></FormControl
      >
    </div>
    <FormControl id="student-address" label="ที่อยู่"
      ><textarea
        class="control"
        id="student-address"
        rows="2"
        maxlength="2000"
        bind:value={data.address}
      ></textarea></FormControl
    >
    <Checkbox label="แสดงในรายการที่เปิดใช้งาน" bind:checked={data.active} disabled={!canArchive} />
    <h3>ผู้ปกครอง</h3>
    {#each guardians as link, i (i)}<section class="guardian stack">
        <div class="row between">
          <strong>{link.label ?? `ผู้ปกครองใหม่ ${i + 1}`}</strong><Button
            variant="invisible"
            onclick={() => remove(i)}>นำออกจากนักเรียน</Button
          >
        </div>
        {#if link.data}<div class="field-grid">
            {#each guardianFields as field (field.key)}<FormControl
                id={`guardian-${i}-${field.key}`}
                label={field.label}
                ><TextInput
                  id={`guardian-${i}-${field.key}`}
                  bind:value={link.data[field.key]}
                  required={field.key === 'firstName' || field.key === 'lastName'}
                /></FormControl
              >{/each}
          </div>{/if}
        <FormControl id={`relationship-${i}`} label="ความสัมพันธ์"
          ><TextInput
            id={`relationship-${i}`}
            required
            bind:value={link.relationship}
          /></FormControl
        >
        <label class="row"
          ><input
            type="radio"
            name="primary-guardian"
            checked={link.isPrimary}
            onchange={() => {
              guardians.forEach((g, j) => (g.isPrimary = i === j))
              dirty.set(true)
            }}
          />ผู้ติดต่อหลัก</label
        >
      </section>{/each}
    <Button variant="default" disabled={guardians.length >= 10} onclick={addGuardian}
      >เพิ่มผู้ปกครองใหม่</Button
    >
    <details>
      <summary>เชื่อมโยงผู้ปกครองเดิม (เช่น พี่น้องร่วมผู้ปกครอง)</summary>
      <div class="stack">
        <div class="row">
          <TextInput
            aria-label="ค้นหาผู้ปกครองเดิม"
            bind:value={guardianSearch}
            onkeydown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void searchGuardians()
              }
            }}
          /><Button variant="default" loading={searching} onclick={() => searchGuardians()}
            >ค้นหาผู้ปกครอง</Button
          >
        </div>
        <select class="control" aria-label="ผู้ปกครองเดิม" bind:value={chosen}
          ><option value="">เลือกผู้ปกครอง</option>{#each available as g (g.id)}<option value={g.id}
              >{g.label}</option
            >{/each}</select
        >
        <div class="row">
          <Button
            variant="default"
            disabled={searching || guardianPage === 1}
            onclick={() => searchGuardians(guardianPage - 1)}>ก่อนหน้า</Button
          ><Button
            variant="default"
            disabled={searching || guardianPage * 25 >= guardianTotal}
            onclick={() => searchGuardians(guardianPage + 1)}>ถัดไป</Button
          ><Button
            variant="default"
            disabled={!chosen || guardians.length >= 10}
            onclick={linkGuardian}>เชื่อมโยง</Button
          >
        </div>
      </div>
    </details>
  </fieldset>
  <div class="dialog-actions">
    <Button variant="default" disabled={saving} onclick={oncancel}>ยกเลิก</Button><Button
      type="submit"
      loading={saving}>บันทึกนักเรียน</Button
    >
  </div>
</form>

<style>
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .guardian {
    border: 1px solid var(--border-default);
    border-radius: var(--radius-default);
    padding: 12px;
  }
  summary {
    cursor: pointer;
    color: var(--accent-fg);
  }
  details > div {
    margin-top: 12px;
  }
</style>
