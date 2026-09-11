import type { AcademicService } from '../src/main/services/academic.service'
import type { AssessmentService } from '../src/main/services/assessment.service'
export function seedAssessments(
  academics: AcademicService,
  assessments: AssessmentService,
  senderId: number,
) {
  const components = [
    { name: 'งานระหว่างเรียน', maxScore: '20', weight: '20' },
    { name: 'สอบกลางภาค', maxScore: '30', weight: '30' },
    { name: 'สอบปลายภาค', maxScore: '50', weight: '50' },
  ]
  for (const course of academics.list(senderId, 'course', { page: 1, pageSize: 100, search: '' })
    .items)
    for (const [sortOrder, data] of components.entries())
      assessments.save(senderId, {
        courseId: course.id,
        ...data,
        description: 'รายการประเมินสาธิต ยังไม่มีคะแนนนักเรียน',
        sortOrder,
        active: true,
      })
}
