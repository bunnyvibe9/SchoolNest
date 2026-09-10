import { and, eq, inArray } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { employee, employeeRole } from '../database/schema/employee'
import { course, courseTeacher } from '../database/schema/teaching'
import { role } from '../database/schema/auth'
import type { AcademicData } from '../../shared/schemas/academic'
export class TeachingRepository {
  constructor(private readonly db: SchoolDatabase) {}
  saveEmployee(
    id: string,
    schoolId: string,
    input: AcademicData<'employee'>,
    now: string,
    exists: boolean,
  ) {
    const { teachingRoles, ...data } = input
    if (exists)
      this.db
        .update(employee)
        .set({ ...data, updatedAt: now })
        .where(eq(employee.id, id))
        .run()
    else
      this.db
        .insert(employee)
        .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
        .run()
    const roles = teachingRoles.length
      ? this.db
          .select({ id: role.id })
          .from(role)
          .where(and(eq(role.schoolId, schoolId), inArray(role.code, teachingRoles)))
          .all()
      : []
    this.db.delete(employeeRole).where(eq(employeeRole.employeeId, id)).run()
    if (roles.length)
      this.db
        .insert(employeeRole)
        .values(roles.map((role) => ({ employeeId: id, roleId: role.id })))
        .run()
  }
  saveCourse(
    id: string,
    schoolId: string,
    input: AcademicData<'course'>,
    now: string,
    exists: boolean,
  ) {
    const { teachers, ...data } = input
    if (exists)
      this.db
        .update(course)
        .set({ ...data, updatedAt: now })
        .where(eq(course.id, id))
        .run()
    else
      this.db
        .insert(course)
        .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
        .run()
    this.db.delete(courseTeacher).where(eq(courseTeacher.courseId, id)).run()
    if (teachers.length)
      this.db
        .insert(courseTeacher)
        .values(teachers.map((teacher) => ({ ...teacher, courseId: id })))
        .run()
  }
}
