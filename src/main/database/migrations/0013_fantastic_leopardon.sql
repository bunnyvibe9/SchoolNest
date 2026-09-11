-- Rebuild the dependent records before replacing their parent; foreign keys stay enabled.
CREATE TABLE `__new_attendance_session` (
	`id` text PRIMARY KEY NOT NULL,
	`creation_note` text DEFAULT '' NOT NULL,
	`timetable_id` text,
	`course_id` text NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`label` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`timetable_id`) REFERENCES `timetable`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "attendance_session_status" CHECK("__new_attendance_session"."status" IN ('draft','saved','cancelled')),
	CONSTRAINT "attendance_session_times" CHECK("__new_attendance_session"."start_time" < "__new_attendance_session"."end_time")
);
--> statement-breakpoint
INSERT INTO `__new_attendance_session`("id", "creation_note", "timetable_id", "course_id", "date", "start_time", "end_time", "label", "status", "reason", "created_at", "updated_at") SELECT "id", '', "timetable_id", "course_id", "date", "start_time", "end_time", "label", "status", "reason", "created_at", "updated_at" FROM `attendance_session`;--> statement-breakpoint
CREATE TABLE `__new_attendance_record` (
 `session_id` text NOT NULL,
 `student_id` text NOT NULL,
 `enrollment_id` text NOT NULL,
 `student_code` text NOT NULL,
 `student_name` text NOT NULL,
 `status` text,
 `note` text DEFAULT '' NOT NULL,
 PRIMARY KEY (`session_id`, `student_id`),
 FOREIGN KEY (`session_id`) REFERENCES `__new_attendance_session`(`id`) ON UPDATE no action ON DELETE restrict,
 FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
 FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE restrict,
 CONSTRAINT "attendance_record_status" CHECK("__new_attendance_record"."status" IS NULL OR "__new_attendance_record"."status" IN ('present','absent','late','excused'))
);
--> statement-breakpoint
INSERT INTO `__new_attendance_record` SELECT "session_id", "student_id", "enrollment_id", "student_code", "student_name", "status", "note" FROM `attendance_record`;
--> statement-breakpoint
DROP TABLE `attendance_record`;
--> statement-breakpoint
DROP TABLE `attendance_session`;--> statement-breakpoint
ALTER TABLE `__new_attendance_session` RENAME TO `attendance_session`;--> statement-breakpoint
ALTER TABLE `__new_attendance_record` RENAME TO `attendance_record`;
--> statement-breakpoint
CREATE INDEX `attendance_student` ON `attendance_record` (`student_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_live_slot_date` ON `attendance_session` (`timetable_id`,`date`) WHERE "attendance_session"."status" != 'cancelled';--> statement-breakpoint
CREATE INDEX `attendance_course_date` ON `attendance_session` (`course_id`,`date`);