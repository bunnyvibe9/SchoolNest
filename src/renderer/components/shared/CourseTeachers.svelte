<script lang="ts">
  import AcademicPicker from './AcademicPicker.svelte'
  import MonoButton from '../mono/MonoButton.svelte'
  import type { AcademicData } from '../../../shared/schemas/academic'
  let {
    value,
    onchange,
    disabled = false,
  }: {
    value: AcademicData<'course'>['teachers']
    onchange: (rows: AcademicData<'course'>['teachers']) => void
    disabled?: boolean
  } = $props()
</script>

<fieldset {disabled}>
  <legend>ผู้สอน</legend>
  <div class="stack">
    {#each value as teacher, index (index)}<div class="assignment">
        <AcademicPicker
          kind="employee"
          id={`course-teacher-${index}`}
          label={`ครูผู้สอน ${index + 1}`}
          value={teacher.teacherId}
          teachersOnly
          required
          {disabled}
          onchange={(id) =>
            onchange(value.map((row, i) => (i === index ? { ...row, teacherId: id } : row)))}
        /><select
          class="control"
          aria-label={`บทบาทผู้สอน ${index + 1}`}
          value={teacher.role}
          onchange={(event) =>
            onchange(
              value.map((row, i) =>
                i === index
                  ? { ...row, role: event.currentTarget.value === 'main' ? 'main' : 'assistant' }
                  : row,
              ),
            )}
          ><option value="main">ครูหลัก</option><option value="assistant">ครูผู้ช่วย</option
          ></select
        ><MonoButton
          variant="ghost"
          aria-label={`ลบผู้สอน ${index + 1}`}
          {disabled}
          onclick={() => onchange(value.filter((_, i) => i !== index))}>ลบ</MonoButton
        >
      </div>{/each}<MonoButton
      variant="secondary"
      disabled={disabled || value.length >= 50}
      onclick={() =>
        onchange([...value, { teacherId: '', role: value.length ? 'assistant' : 'main' }])}
      >เพิ่มผู้สอน</MonoButton
    >
  </div>
</fieldset>

<style>
  fieldset {
    border: 1px solid var(--border);
    padding: 16px;
  }
  legend {
    padding: 0 8px;
  }
  .assignment {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 100px 60px;
    align-items: end;
    gap: 12px;
  }
</style>
