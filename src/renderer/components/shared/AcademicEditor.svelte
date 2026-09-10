<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import {
    saveAcademicSchema,
    type AcademicKind,
    type AcademicItem,
    type AcademicData,
  } from '../../../shared/schemas/academic'
  import { academicFields, academicDefaults } from '../../pages/academic-fields'
  import MonoButton from '../mono/MonoButton.svelte'
  import MonoFormField from '../mono/MonoFormField.svelte'
  import AcademicPicker from './AcademicPicker.svelte'
  import CourseTeachers from './CourseTeachers.svelte'
  import { dirty } from '../../stores/navigation'
  import { unwrap, message } from '../../utils/result'
  let {
    kind,
    existing,
    onsaved,
    saving = $bindable(false),
    teachersOnly = false,
  }: {
    kind: AcademicKind
    existing: AcademicItem | null
    onsaved: () => Promise<void>
    saving?: boolean
    teachersOnly?: boolean
  } = $props()
  let draft = $state<Record<string, unknown>>({}),
    error = $state(''),
    fieldErrors = $state<Record<string, string>>({}),
    yearId = $state<string | undefined>(),
    schemes = $state<{ id: string; name: string }[]>([]),
    ready = $state(false)
  const teachers = $derived((draft.teachers ?? []) as AcademicData<'course'>['teachers'])
  function change(key: string, value: unknown) {
    draft[key] = value
    dirty.set(true)
    delete fieldErrors[key]
  }
  onMount(() => {
    draft = structuredClone(existing ? $state.snapshot(existing.data) : academicDefaults[kind])
    if (kind === 'employee' && !existing && teachersOnly) draft.teachingRoles = ['teacher']
    ready = true
    if (kind === 'course')
      void window.school.academics
        .gradingSchemes()
        .then((result) => {
          schemes = unwrap(result)
          if (!draft.gradingSchemeId) draft.gradingSchemeId = schemes[0]?.id ?? ''
        })
        .catch((cause: unknown) => (error = message(cause)))
  })
  onDestroy(() => dirty.set(false))
  async function save(event: SubmitEvent) {
    event.preventDefault()
    error = ''
    fieldErrors = {}
    const result = saveAcademicSchema.safeParse({
      kind,
      data: $state.snapshot(draft),
      id: existing?.id,
      expectedUpdatedAt: existing?.updatedAt,
    })
    if (!result.success) {
      for (const issue of result.error.issues)
        fieldErrors[String(issue.path[1] ?? '')] = issue.message
      error = 'กรุณาตรวจสอบข้อมูลที่ระบุด้านล่าง'
      return
    }
    saving = true
    try {
      unwrap(await window.school.academics[kind].save(result.data))
      dirty.set(false)
      await onsaved()
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
</script>

<form class="stack" onsubmit={save}>
  {#if error}<p class="error" role="alert">{error}</p>{/if}{#if ready}<fieldset
      disabled={saving}
      class="fields"
    >
      <div class="field-grid">
        {#each academicFields[kind] as field (field.key)}<div
            class:wide={field.type === 'reference' || field.type === 'textarea'}
          >
            {#if field.type === 'checkbox'}<label class="row"
                ><input
                  type="checkbox"
                  checked={!!draft[field.key]}
                  onchange={(event) => change(field.key, event.currentTarget.checked)}
                />{field.label}</label
              >{:else}<MonoFormField
                id={`academic-${field.key}`}
                label={field.label}
                required={field.required}
                error={fieldErrors[field.key]}
                >{#if field.type === 'reference' && field.reference}<AcademicPicker
                    kind={field.reference}
                    id={`academic-${field.key}`}
                    label={field.label}
                    required={field.required}
                    disabled={saving || (!!existing && field.key === 'academicYearId')}
                    value={String(draft[field.key] ?? '')}
                    teachersOnly={field.reference === 'employee'}
                    parentId={kind === 'course' && field.key === 'classroomId' ? yearId : undefined}
                    onchange={(id) => {
                      change(field.key, id || (field.required ? '' : null))
                      if (field.key === 'semesterId') {
                        change('classroomId', '')
                        yearId = undefined
                      }
                    }}
                    onresolve={(row) => {
                      if (field.key === 'semesterId') yearId = row.parentId
                    }}
                  />{:else if field.type === 'textarea'}<textarea
                    id={`academic-${field.key}`}
                    class="control"
                    rows={3}
                    maxlength={2000}
                    value={String(draft[field.key] ?? '')}
                    oninput={(event) => change(field.key, event.currentTarget.value)}
                  ></textarea>{:else if field.type === 'select'}<select
                    class="control"
                    id={`academic-${field.key}`}
                    value={String(draft[field.key] ?? '')}
                    onchange={(event) => change(field.key, event.currentTarget.value)}
                    >{#each field.choices ?? [] as option (option.value)}<option
                        value={option.value}>{option.label}</option
                      >{/each}</select
                  >{:else}<input
                    class="control"
                    id={`academic-${field.key}`}
                    type={field.type}
                    value={draft[field.key] === null ? '' : String(draft[field.key] ?? '')}
                    required={field.required}
                    min={field.min}
                    max={field.max}
                    step={field.step ?? 1}
                    maxlength={field.key.toLowerCase().includes('code') ? 40 : 200}
                    aria-invalid={!!fieldErrors[field.key]}
                    aria-describedby={fieldErrors[field.key]
                      ? `academic-${field.key}-error`
                      : undefined}
                    oninput={(event) =>
                      change(
                        field.key,
                        field.type === 'number'
                          ? event.currentTarget.valueAsNumber
                          : field.type === 'date' && !event.currentTarget.value && !field.required
                            ? null
                            : event.currentTarget.value,
                      )}
                  />{/if}</MonoFormField
              >{/if}
          </div>{/each}
      </div>
    </fieldset>
    {#if kind === 'employee'}<fieldset disabled={saving}>
        <legend>บทบาทในการทำงาน (ไม่ใช่สิทธิ์เข้าสู่ระบบ)</legend
        >{#each [{ value: 'teacher', label: 'ครูผู้สอน' }, { value: 'homeroom_teacher', label: 'ครูประจำชั้น' }] as option (option.value)}<label
            class="row"
            ><input
              type="checkbox"
              checked={(draft.teachingRoles as string[]).includes(option.value)}
              onchange={(event) => {
                const current = draft.teachingRoles as string[]
                change(
                  'teachingRoles',
                  event.currentTarget.checked
                    ? [...current, option.value]
                    : current.filter((role) => role !== option.value),
                )
              }}
            />{option.label}</label
          >{/each}{#if fieldErrors.teachingRoles}<p role="alert">
            {fieldErrors.teachingRoles}
          </p>{/if}
      </fieldset>{:else if kind === 'course'}<MonoFormField
        id="grading-scheme"
        label="เกณฑ์การตัดเกรด"
        required
        ><select
          id="grading-scheme"
          class="control"
          required
          disabled={saving}
          value={String(draft.gradingSchemeId ?? '')}
          onchange={(event) => change('gradingSchemeId', event.currentTarget.value)}
          ><option value="">— เลือกเกณฑ์ —</option>{#each schemes as scheme (scheme.id)}<option
              value={scheme.id}>{scheme.name}</option
            >{/each}</select
        ></MonoFormField
      ><CourseTeachers
        value={teachers}
        disabled={saving}
        onchange={(rows) => change('teachers', rows)}
      />{#if fieldErrors.teachers}<p role="alert">{fieldErrors.teachers}</p>{/if}{/if}<MonoButton
      type="submit"
      loading={saving}>บันทึก</MonoButton
    >{/if}
</form>

<style>
  fieldset {
    border: 1px solid var(--border);
    padding: 16px;
  }
  legend {
    padding: 0 8px;
  }
  fieldset.fields {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .wide {
    grid-column: 1 / -1;
  }
  input[type='checkbox'] {
    accent-color: var(--fg);
    width: 18px;
    height: 18px;
  }
  label.row {
    padding: 8px 0;
  }
</style>
