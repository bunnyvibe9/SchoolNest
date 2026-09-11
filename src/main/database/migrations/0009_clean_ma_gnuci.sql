CREATE TABLE `grade_revision` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` text NOT NULL,
	`reopened_at` text,
	`reason` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grade_revision_current` ON `grade_revision` (`course_id`) WHERE "grade_revision"."reopened_at" IS NULL;--> statement-breakpoint
CREATE INDEX `grade_revision_course` ON `grade_revision` (`course_id`);--> statement-breakpoint
CREATE TABLE `score_sheet` (
	`id` text PRIMARY KEY NOT NULL,
	`assessment_id` text NOT NULL,
	`roster_date` text NOT NULL,
	`assessment_name` text NOT NULL,
	`max_score` real NOT NULL,
	`cancelled` integer DEFAULT false NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessment`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "score_sheet_cancelled" CHECK("score_sheet"."cancelled" IN (0,1)),
	CONSTRAINT "score_sheet_max" CHECK("score_sheet"."max_score" > 0 AND "score_sheet"."max_score" <= 10000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `score_sheet_current` ON `score_sheet` (`assessment_id`) WHERE "score_sheet"."cancelled" = 0;--> statement-breakpoint
CREATE INDEX `score_sheet_assessment` ON `score_sheet` (`assessment_id`);--> statement-breakpoint
CREATE TABLE `student_score` (
	`sheet_id` text NOT NULL,
	`student_id` text NOT NULL,
	`enrollment_id` text NOT NULL,
	`student_code` text NOT NULL,
	`student_name` text NOT NULL,
	`score` real,
	PRIMARY KEY(`sheet_id`, `student_id`),
	FOREIGN KEY (`sheet_id`) REFERENCES `score_sheet`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "student_score_range" CHECK("student_score"."score" IS NULL OR ("student_score"."score" >= 0 AND "student_score"."score" <= 10000))
);
--> statement-breakpoint
CREATE INDEX `student_score_student` ON `student_score` (`student_id`);