import { Decimal } from 'decimal.js'
import { assertRule } from './academic-rules'
import type { GradeSnapshot } from '../../shared/schemas/scores'
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP })
export function calculateGrade(
  components: { score: string; maxScore: string; weight: string }[],
  maxScore: string,
  ranges: GradeSnapshot['ranges'],
) {
  assertRule(
    components.length > 0 &&
      components.reduce((sum, row) => sum.plus(row.weight), new D(0)).eq(100),
    'น้ำหนักต้องรวม 100%',
  )
  const sorted = [...ranges].sort((a, b) => a.minScore - b.minScore)
  assertRule(
    sorted.length > 0 &&
      sorted[0]!.minScore === 0 &&
      sorted.at(-1)!.maxScore === 100 &&
      sorted.every(
        (row, i) =>
          Number.isFinite(row.gradePoint) &&
          row.gradePoint >= 0 &&
          row.minScore < row.maxScore &&
          (i === 0 || sorted[i - 1]!.maxScore === row.minScore),
      ),
    'เกณฑ์เกรดต้องครอบคลุม 0–100 โดยไม่มีช่องว่างหรือช่วงทับซ้อน',
  )
  for (const row of components)
    assertRule(
      new D(row.maxScore).gt(0) &&
        new D(row.score).gte(0) &&
        new D(row.score).lte(row.maxScore) &&
        new D(row.weight).gt(0),
      'คะแนนต้องอยู่ระหว่าง 0 และคะแนนเต็ม',
    )
  const percentage = components
    .reduce((sum, row) => sum.plus(new D(row.score).div(row.maxScore).times(row.weight)), new D(0))
    .toDecimalPlaces(2)
  const range = sorted.find(
    (row) =>
      percentage.gte(row.minScore) &&
      (percentage.lt(row.maxScore) || (percentage.eq(100) && row.maxScore === 100)),
  )!
  return {
    percentage: percentage.toFixed(2),
    coursePoints: percentage.times(maxScore).div(100).toFixed(2),
    grade: range.grade,
    gradePoint: new D(range.gradePoint).toFixed(2),
  }
}
