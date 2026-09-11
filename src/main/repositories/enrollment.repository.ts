import { and, eq, ne, isNull } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { enrollment, classroomHistory } from '../database/schema/student'
import { academicYear } from '../database/schema/academic'
export class EnrollmentRepository {
  constructor(private readonly db: SchoolDatabase) {}
  find(id: string) {
    return this.db.select().from(enrollment).where(eq(enrollment.id, id)).get()
  }
  forStudent(id: string) {
    return this.db.select().from(enrollment).where(eq(enrollment.studentId, id)).all()
  }
  forYear(id: string) {
    return this.db.select().from(enrollment).where(eq(enrollment.academicYearId, id)).all()
  }
  intervals(roomId: string, excludeEnrollmentId?: string) {
    return this.db
      .select({
        startDate: classroomHistory.startDate,
        endDate: classroomHistory.endDate,
        yearEnd: academicYear.endDate,
        status: enrollment.status,
      })
      .from(classroomHistory)
      .innerJoin(enrollment, eq(enrollment.id, classroomHistory.enrollmentId))
      .innerJoin(academicYear, eq(academicYear.id, enrollment.academicYearId))
      .where(
        and(
          eq(classroomHistory.classroomId, roomId),
          isNull(classroomHistory.cancelledAt),
          excludeEnrollmentId ? ne(enrollment.id, excludeEnrollmentId) : undefined,
        ),
      )
      .all()
  }
  create(id: string, studentId: string, academicYearId: string, now: string) {
    this.db
      .insert(enrollment)
      .values({ id, studentId, academicYearId, status: 'active', createdAt: now, updatedAt: now })
      .run()
  }
  addHistory(
    id: string,
    enrollmentId: string,
    classroomId: string,
    startDate: string,
    reason: string,
    now: string,
  ) {
    this.db
      .insert(classroomHistory)
      .values({ id, enrollmentId, classroomId, startDate, reason, createdAt: now, updatedAt: now })
      .run()
  }
  closeHistory(id: string, endDate: string | null, now: string) {
    this.db
      .update(classroomHistory)
      .set({ endDate, updatedAt: now })
      .where(eq(classroomHistory.id, id))
      .run()
  }
  update(
    id: string,
    now: string,
    end?: { status: 'completed' | 'withdrawn'; endDate: string; reason: string },
  ) {
    this.db
      .update(enrollment)
      .set({ ...end, updatedAt: now })
      .where(eq(enrollment.id, id))
      .run()
  }
  cancelTransfer(id: string, reason: string, now: string) {
    this.db
      .update(classroomHistory)
      .set({ cancelledAt: now, cancellationReason: reason, updatedAt: now })
      .where(eq(classroomHistory.id, id))
      .run()
  }
  correctTransfer(
    historyId: string,
    classroomId: string,
    startDate: string,
    reason: string,
    now: string,
  ) {
    this.db
      .update(classroomHistory)
      .set({ classroomId, startDate, reason, updatedAt: now })
      .where(eq(classroomHistory.id, historyId))
      .run()
  }
  reopen(id: string, historyId: string, reason: string, now: string) {
    this.db
      .update(classroomHistory)
      .set({ endDate: null, updatedAt: now })
      .where(eq(classroomHistory.id, historyId))
      .run()
    this.db
      .update(enrollment)
      .set({ status: 'active', endDate: null, reason, updatedAt: now })
      .where(eq(enrollment.id, id))
      .run()
  }
  yearHistory(yearId: string) {
    return this.db
      .select({ startDate: classroomHistory.startDate, endDate: classroomHistory.endDate })
      .from(classroomHistory)
      .innerJoin(enrollment, eq(enrollment.id, classroomHistory.enrollmentId))
      .where(and(eq(enrollment.academicYearId, yearId)))
      .all()
  }
}
