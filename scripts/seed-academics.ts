import type { AcademicService } from '../src/main/services/academic.service'
export function seedAcademics(service: AcademicService, senderId: number) {
  const query = { page: 1, pageSize: 100, search: '' }
  const year = service
    .list(senderId, 'year', query)
    .items.find((item) => item.kind === 'year' && item.data.isCurrent)
  const semester = service
    .list(senderId, 'semester', query)
    .items.find(
      (item) =>
        item.kind === 'semester' && item.data.isCurrent && item.data.academicYearId === year?.id,
    )
  const scheme = service.schemes(senderId)[0]
  if (!year || !semester || !scheme) throw new Error('Setup must complete before seeding academics')
  const levels = ['ป.1', 'ป.2', 'ม.1', 'ม.2'].map((nameTh, index) =>
    service.save(senderId, {
      kind: 'level',
      data: {
        code: ['P1', 'P2', 'M1', 'M2'][index]!,
        nameTh,
        nameEn: '',
        levelNo: [1, 2, 7, 8][index]!,
        sortOrder: index + 1,
        active: true,
      },
    }),
  )
  const names = ['สมชาย', 'สมหญิง', 'วิชัย', 'กมลา', 'ประภา']
  const teachers = names.map((firstName, index) =>
    service.save(senderId, {
      kind: 'employee',
      data: {
        employeeCode: `T00${index + 1}`,
        prefix: 'ครู',
        firstName,
        lastName: 'ตัวอย่าง',
        firstNameEn: '',
        lastNameEn: '',
        phone: '',
        email: '',
        position: 'ครูผู้สอน',
        department: 'วิชาการ',
        hireDate: '2026-05-01',
        status: 'active',
        active: true,
        teachingRoles: ['teacher', 'homeroom_teacher'],
      },
    }),
  )
  const rooms = [
    ['P1-1', 'ป.1/1', 0],
    ['P1-2', 'ป.1/2', 0],
    ['M1-1', 'ม.1/1', 2],
  ] as const
  const classrooms = rooms.map(([code, name, level], index) =>
    service.save(senderId, {
      kind: 'classroom',
      data: {
        code,
        name,
        academicYearId: year.id,
        gradeLevelId: levels[level]!.id,
        homeroomTeacherId: teachers[index]!.id,
        capacity: 40,
        active: true,
      },
    }),
  )
  const subjects = [
    ['THAI', 'ภาษาไทย'],
    ['MATH', 'คณิตศาสตร์'],
    ['SCI', 'วิทยาศาสตร์'],
    ['ENG', 'ภาษาอังกฤษ'],
    ['SOC', 'สังคมศึกษา'],
  ] as const
  for (const [index, [code, nameTh]] of subjects.entries()) {
    const subject = service.save(senderId, {
      kind: 'subject',
      data: {
        code,
        nameTh,
        nameEn: '',
        description: 'ข้อมูลสาธิตสำหรับพัฒนา',
        credit: 1,
        active: true,
      },
    })
    for (const [roomIndex, classroom] of classrooms.entries())
      service.save(senderId, {
        kind: 'course',
        data: {
          code: `${code}-2569-1-${rooms[roomIndex]![0]}`,
          subjectId: subject.id,
          classroomId: classroom.id,
          semesterId: semester.id,
          gradingSchemeId: scheme.id,
          maxScore: 100,
          active: true,
          teachers: [{ teacherId: teachers[index]!.id, role: 'main' }],
        },
      })
  }
}
