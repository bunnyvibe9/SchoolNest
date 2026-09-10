import type { AcademicService } from '../src/main/services/academic.service'
import type { StudentService } from '../src/main/services/student.service'
import type { EnrollmentService } from '../src/main/services/enrollment.service'
export function seedStudents(
  academics: AcademicService,
  students: StudentService,
  enrollments: EnrollmentService,
  senderId: number,
) {
  const query = { page: 1, pageSize: 100, search: '' }
  const year = academics
    .list(senderId, 'year', query)
    .items.find((row) => row.kind === 'year' && row.data.isCurrent)
  if (!year || year.kind !== 'year') throw Error('Current academic year required')
  const rooms = academics.list(senderId, 'classroom', {
    ...query,
    parentId: year.id,
    active: true,
  }).items
  if (!rooms.length) throw Error('Seed classrooms before students')
  let guardianId: string | undefined
  for (let index = 0; index < 30; index++) {
    const number = String(index + 1).padStart(3, '0')
    const student = students.save(senderId, {
      data: {
        studentCode: `DEMO-${number}`,
        prefix: '',
        firstName: `นักเรียนตัวอย่าง ${number}`,
        lastName: 'ข้อมูลสาธิต',
        firstNameEn: '',
        lastNameEn: '',
        nickname: '',
        nationalId: '',
        birthDate: '2020-01-01',
        gender: 'unspecified',
        phone: '',
        email: '',
        address: 'ข้อมูลสาธิต ไม่ใช่ประวัติบุคคลจริง',
        admissionDate: year.data.startDate,
        status: 'studying',
        active: true,
      },
      guardians: [
        {
          ...(index % 2 && guardianId
            ? { guardianId }
            : {
                data: {
                  firstName: `ผู้ปกครองตัวอย่าง ${Math.floor(index / 2) + 1}`,
                  lastName: 'ข้อมูลสาธิต',
                  phone: '',
                  email: '',
                  address: '',
                  occupation: '',
                },
              }),
          relationship: 'ผู้ปกครอง',
          isPrimary: true,
        },
      ],
    })
    guardianId = student.guardians[0]!.id
    enrollments.create(senderId, {
      studentId: student.id,
      academicYearId: year.id,
      classroomId: rooms[index % rooms.length]!.id,
      startDate: year.data.startDate,
    })
  }
}
