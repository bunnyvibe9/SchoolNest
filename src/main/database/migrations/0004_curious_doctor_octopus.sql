CREATE TABLE `student_classroom_history` (
	`id` text PRIMARY KEY NOT NULL,
	`enrollment_id` text NOT NULL,
	`classroom_id` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`classroom_id`) REFERENCES `classroom`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "history_dates" CHECK("student_classroom_history"."end_date" IS NULL OR "student_classroom_history"."end_date" > "student_classroom_history"."start_date")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `history_enrollment_start` ON `student_classroom_history` (`enrollment_id`,`start_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `history_open_enrollment` ON `student_classroom_history` (`enrollment_id`) WHERE "student_classroom_history"."end_date" IS NULL;--> statement-breakpoint
CREATE INDEX `history_classroom_dates` ON `student_classroom_history` (`classroom_id`,`start_date`,`end_date`);--> statement-breakpoint
CREATE TABLE `enrollment` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`academic_year_id` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`end_date` text,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`academic_year_id`) REFERENCES `academic_year`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "enrollment_status" CHECK("enrollment"."status" IN ('active','completed','withdrawn')),
	CONSTRAINT "enrollment_end_state" CHECK(("enrollment"."status" = 'active' AND "enrollment"."end_date" IS NULL) OR ("enrollment"."status" != 'active' AND "enrollment"."end_date" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `enrollment_student_year` ON `enrollment` (`student_id`,`academic_year_id`);--> statement-breakpoint
CREATE INDEX `enrollment_year` ON `enrollment` (`academic_year_id`);--> statement-breakpoint
CREATE TABLE `guardian` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`occupation` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `guardian_school_name` ON `guardian` (`school_id`,`first_name`,`last_name`);--> statement-breakpoint
CREATE TABLE `student` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`student_code` text NOT NULL,
	`prefix` text DEFAULT '' NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`first_name_en` text DEFAULT '' NOT NULL,
	`last_name_en` text DEFAULT '' NOT NULL,
	`nickname` text DEFAULT '' NOT NULL,
	`national_id` text DEFAULT '' NOT NULL,
	`birth_date` text,
	`gender` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`admission_date` text,
	`status` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "student_active" CHECK("student"."active" IN (0,1)),
	CONSTRAINT "student_gender" CHECK("student"."gender" IN ('male','female','unspecified')),
	CONSTRAINT "student_status" CHECK("student"."status" IN ('studying','graduated','transferred','withdrawn','suspended'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_school_code` ON `student` (`school_id`,`student_code`);--> statement-breakpoint
CREATE INDEX `student_school_name` ON `student` (`school_id`,`first_name`,`last_name`);--> statement-breakpoint
CREATE TABLE `student_guardian` (
	`student_id` text NOT NULL,
	`guardian_id` text NOT NULL,
	`relationship` text NOT NULL,
	`is_primary` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`student_id`, `guardian_id`),
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`guardian_id`) REFERENCES `guardian`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "student_guardian_flags" CHECK("student_guardian"."active" IN (0,1) AND "student_guardian"."is_primary" IN (0,1))
);
--> statement-breakpoint
CREATE INDEX `student_guardian_guardian` ON `student_guardian` (`guardian_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `student_primary_guardian` ON `student_guardian` (`student_id`) WHERE "student_guardian"."is_primary" = 1 AND "student_guardian"."active" = 1;