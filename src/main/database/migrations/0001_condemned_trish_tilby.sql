CREATE TABLE `employee` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`employee_code` text NOT NULL,
	`prefix` text DEFAULT '' NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`first_name_en` text DEFAULT '' NOT NULL,
	`last_name_en` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`image_url` text,
	`position` text DEFAULT '' NOT NULL,
	`department` text DEFAULT '' NOT NULL,
	`hire_date` text,
	`status` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "employee_status" CHECK("employee"."status" IN ('active','resigned','retired','suspended')),
	CONSTRAINT "employee_active" CHECK("employee"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `employee_school_code` ON `employee` (`school_id`,`employee_code`);--> statement-breakpoint
CREATE TABLE `employee_role` (
	`employee_id` text NOT NULL,
	`role_id` text NOT NULL,
	PRIMARY KEY(`employee_id`, `role_id`),
	FOREIGN KEY (`employee_id`) REFERENCES `employee`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE TABLE `grading_scheme` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "grading_scheme_active" CHECK("grading_scheme"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grading_scheme_school_name` ON `grading_scheme` (`school_id`,`name`);--> statement-breakpoint
CREATE TABLE `grading_scheme_item` (
	`id` text PRIMARY KEY NOT NULL,
	`grading_scheme_id` text NOT NULL,
	`min_score` real NOT NULL,
	`max_score` real NOT NULL,
	`grade` text NOT NULL,
	`grade_point` real NOT NULL,
	`sort_order` integer NOT NULL,
	FOREIGN KEY (`grading_scheme_id`) REFERENCES `grading_scheme`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "grading_scheme_item_range" CHECK("grading_scheme_item"."min_score" >= 0 AND "grading_scheme_item"."max_score" <= 100 AND "grading_scheme_item"."min_score" < "grading_scheme_item"."max_score" AND "grading_scheme_item"."grade_point" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grading_scheme_item_order` ON `grading_scheme_item` (`grading_scheme_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `classroom` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`academic_year_id` text NOT NULL,
	`grade_level_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`homeroom_teacher_id` text,
	`capacity` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`academic_year_id`) REFERENCES `academic_year`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`grade_level_id`) REFERENCES `grade_level`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`homeroom_teacher_id`) REFERENCES `employee`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "classroom_capacity" CHECK("classroom"."capacity" > 0),
	CONSTRAINT "classroom_active" CHECK("classroom"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `classroom_year_code` ON `classroom` (`school_id`,`academic_year_id`,`code`);--> statement-breakpoint
CREATE INDEX `classroom_homeroom_teacher` ON `classroom` (`homeroom_teacher_id`);--> statement-breakpoint
CREATE TABLE `course` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`semester_id` text NOT NULL,
	`subject_id` text NOT NULL,
	`classroom_id` text NOT NULL,
	`grading_scheme_id` text NOT NULL,
	`code` text NOT NULL,
	`max_score` real NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`semester_id`) REFERENCES `semester`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`classroom_id`) REFERENCES `classroom`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`grading_scheme_id`) REFERENCES `grading_scheme`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "course_max_score" CHECK("course"."max_score" > 0),
	CONSTRAINT "course_active" CHECK("course"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_school_code` ON `course` (`school_id`,`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `course_offering` ON `course` (`semester_id`,`subject_id`,`classroom_id`);--> statement-breakpoint
CREATE INDEX `course_semester` ON `course` (`semester_id`);--> statement-breakpoint
CREATE INDEX `course_classroom` ON `course` (`classroom_id`);--> statement-breakpoint
CREATE TABLE `course_teacher` (
	`course_id` text NOT NULL,
	`teacher_id` text NOT NULL,
	`role` text NOT NULL,
	PRIMARY KEY(`course_id`, `teacher_id`),
	FOREIGN KEY (`course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`teacher_id`) REFERENCES `employee`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "course_teacher_role" CHECK("course_teacher"."role" IN ('main','assistant'))
);
--> statement-breakpoint
CREATE INDEX `course_teacher_employee` ON `course_teacher` (`teacher_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `course_main_teacher` ON `course_teacher` (`course_id`) WHERE "course_teacher"."role" = 'main';--> statement-breakpoint
CREATE TABLE `grade_level` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`code` text NOT NULL,
	`name_th` text NOT NULL,
	`name_en` text DEFAULT '' NOT NULL,
	`level_no` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "grade_level_numbers" CHECK("grade_level"."level_no" >= 0 AND "grade_level"."sort_order" >= 0),
	CONSTRAINT "grade_level_active" CHECK("grade_level"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grade_level_school_code` ON `grade_level` (`school_id`,`code`);--> statement-breakpoint
CREATE TABLE `subject` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`code` text NOT NULL,
	`name_th` text NOT NULL,
	`name_en` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`credit` real NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "subject_credit" CHECK("subject"."credit" >= 0),
	CONSTRAINT "subject_active" CHECK("subject"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subject_school_code` ON `subject` (`school_id`,`code`);