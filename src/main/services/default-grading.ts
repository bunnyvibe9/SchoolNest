import { randomUUID } from 'node:crypto'
import { gradingScheme, gradingSchemeItem } from '../database/schema/grade'
export const defaultGradeRanges = [
  { minScore: 80, maxScore: 100, grade: 'A', gradePoint: 4 },
  { minScore: 75, maxScore: 80, grade: 'B+', gradePoint: 3.5 },
  { minScore: 70, maxScore: 75, grade: 'B', gradePoint: 3 },
  { minScore: 65, maxScore: 70, grade: 'C+', gradePoint: 2.5 },
  { minScore: 60, maxScore: 65, grade: 'C', gradePoint: 2 },
  { minScore: 55, maxScore: 60, grade: 'D+', gradePoint: 1.5 },
  { minScore: 50, maxScore: 55, grade: 'D', gradePoint: 1 },
  { minScore: 0, maxScore: 50, grade: 'F', gradePoint: 0 },
]
export function defaultGradingRecords(
  schoolId: string,
  now: string,
): { scheme: typeof gradingScheme.$inferInsert; items: (typeof gradingSchemeItem.$inferInsert)[] } {
  const id = randomUUID()
  return {
    scheme: {
      id,
      schoolId,
      name: 'เกณฑ์มาตรฐาน 8 ระดับ',
      description: 'ช่วงคะแนนรวมขอบล่าง ไม่รวมขอบบน ยกเว้น 100 คะแนน',
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    items: defaultGradeRanges.map((range, sortOrder) => ({
      id: randomUUID(),
      gradingSchemeId: id,
      ...range,
      sortOrder,
    })),
  }
}
