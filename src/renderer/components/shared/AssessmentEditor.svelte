<script lang="ts">
  import { onMount } from 'svelte'
  import { assessmentSaveSchema, type AssessmentItem } from '../../../shared/schemas/assessment'
  import Button from '../ui/Button.svelte'
  import FormControl from '../ui/FormControl.svelte'
  import Checkbox from '../ui/Checkbox.svelte'
  import { unwrap, message } from '../../utils/result'
  import { dirty } from '../../stores/navigation'
  let {
    courseId,
    existing,
    saving = $bindable(false),
    onsaved,
  }: {
    courseId: string
    existing: AssessmentItem | null
    saving?: boolean
    onsaved: () => Promise<void>
  } = $props()
  let name = $state(''),
    description = $state(''),
    maxScore = $state('100'),
    weight = $state(''),
    sortOrder = $state(0),
    active = $state(true),
    error = $state('')
  onMount(() => {
    if (existing) {
      name = existing.name
      description = existing.description
      maxScore = existing.maxScore
      weight = existing.weight
      sortOrder = existing.sortOrder
      active = existing.active
    }
  })
  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    saving = true
    error = ''
    try {
      const input = assessmentSaveSchema.parse({
        id: existing?.id,
        expectedUpdatedAt: existing?.updatedAt,
        courseId,
        name,
        description,
        maxScore,
        weight,
        sortOrder,
        active,
      })
      unwrap(await window.school.assessments.save(input))
      dirty.set(false)
      await onsaved()
    } catch (cause) {
      error = message(cause)
    } finally {
      saving = false
    }
  }
</script>

<form class="stack" onsubmit={save} oninput={() => dirty.set(true)}>
  <FormControl id="assessment-name" label="ชื่อรายการประเมิน" required
    ><input
      class="control"
      id="assessment-name"
      bind:value={name}
      maxlength="200"
      required
      disabled={saving}
    /></FormControl
  >
  <FormControl id="assessment-description" label="รายละเอียด"
    ><textarea
      class="control"
      id="assessment-description"
      bind:value={description}
      maxlength="2000"
      rows="3"
      disabled={saving}
    ></textarea></FormControl
  >
  <div class="form-grid">
    <FormControl
      id="assessment-max"
      label="คะแนนเต็ม"
      hint="มากกว่า 0 ถึง 10,000 คะแนน · ทศนิยมไม่เกิน 2 ตำแหน่ง"
      required
      ><input
        class="control"
        id="assessment-max"
        type="number"
        min="0.01"
        max="10000"
        step="0.01"
        value={maxScore}
        oninput={(e) => (maxScore = e.currentTarget.value)}
        required
        disabled={saving}
      /></FormControl
    >
    <FormControl
      id="assessment-weight"
      label="น้ำหนัก (%)"
      hint="น้ำหนักรายการที่เปิดใช้งานรวมกันต้องไม่เกิน 100%"
      required
      ><input
        class="control"
        id="assessment-weight"
        type="number"
        min="0.01"
        max="100"
        step="0.01"
        value={weight}
        oninput={(e) => (weight = e.currentTarget.value)}
        required
        disabled={saving}
      /></FormControl
    >
  </div>
  <FormControl id="assessment-order" label="ลำดับแสดงผล" required
    ><input
      class="control"
      id="assessment-order"
      type="number"
      min="0"
      max="10000"
      step="1"
      bind:value={sortOrder}
      required
      disabled={saving}
    /></FormControl
  >
  <Checkbox bind:checked={active} label="เปิดใช้งานรายการประเมิน" disabled={saving} />
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="form-actions">
    <Button type="submit" disabled={saving}
      >{saving ? 'กำลังบันทึก…' : 'บันทึกรายการประเมิน'}</Button
    >
  </div>
</form>
