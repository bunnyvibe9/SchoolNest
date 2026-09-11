import type { AcademicService } from '../src/main/services/academic.service'
import type { ScoresService } from '../src/main/services/scores.service'
import { schoolDate } from '../src/main/services/enrollment-rules'
export function seedScores(academics: AcademicService, scores: ScoresService, sender: number) {
  const courses = academics.list(sender, 'course', {
    page: 1,
    pageSize: 100,
    search: '',
    active: true,
  }).items
  let sheets = 0,
    finalized = 0
  for (const offering of courses) {
    if (offering.kind !== 'course') continue
    const term = academics.get(sender, 'semester', { id: offering.data.semesterId })
    if (term.kind !== 'semester' || term.data.startDate > schoolDate()) continue
    for (const definition of scores
      .book(sender, offering.id)
      .assessments.filter((row) => row.active)) {
      const sheet = scores.create(sender, {
        assessmentId: definition.id,
        rosterDate: term.data.startDate,
      })
      sheets++
      scores.save(sender, {
        id: sheet.id,
        expectedUpdatedAt: sheet.updatedAt,
        entries: sheet.entries.map((row, index) => ({
          studentId: row.studentId,
          score: ((Number(definition.maxScore) * (50 + (index % 10) * 5)) / 100).toFixed(2),
        })),
      })
    }
    if (finalized === 0) {
      const preview = scores.preview(sender, offering.id)
      scores.finalize(sender, { courseId: offering.id, fingerprint: preview.fingerprint })
      finalized++
    }
  }
  return { sheets, finalized }
}
