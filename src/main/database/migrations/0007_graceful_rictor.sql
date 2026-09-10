CREATE TABLE `attendance_record` (
	`session_id` text NOT NULL,
	`student_id` text NOT NULL,
	`enrollment_id` text NOT NULL,
	`student_code` text NOT NULL,
	`student_name` text NOT NULL,
	`status` text,
	`note` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`session_id`, `student_id`),
	FOREIGN KEY (`session_id`) REFERENCES `attendance_session`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "attendance_record_status" CHECK("attendance_record"."status" IS NULL OR "attendance_record"."status" IN ('present','absent','late','excused'))
);
--> statement-breakpoint
CREATE INDEX `attendance_student` ON `attendance_record` (`student_id`);--> statement-breakpoint
CREATE TABLE `attendance_session` (
	`id` text PRIMARY KEY NOT NULL,
	`timetable_id` text NOT NULL,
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
	CONSTRAINT "attendance_session_status" CHECK("attendance_session"."status" IN ('draft','saved','cancelled')),
	CONSTRAINT "attendance_session_times" CHECK("attendance_session"."start_time" < "attendance_session"."end_time")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_live_slot_date` ON `attendance_session` (`timetable_id`,`date`) WHERE "attendance_session"."status" != 'cancelled';--> statement-breakpoint
CREATE INDEX `attendance_course_date` ON `attendance_session` (`course_id`,`date`);