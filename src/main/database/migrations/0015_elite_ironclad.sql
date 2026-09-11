DROP INDEX `history_enrollment_start`;--> statement-breakpoint
DROP INDEX `history_open_enrollment`;--> statement-breakpoint
ALTER TABLE `student_classroom_history` ADD `cancelled_at` text;--> statement-breakpoint
ALTER TABLE `student_classroom_history` ADD `cancellation_reason` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `history_enrollment_start` ON `student_classroom_history` (`enrollment_id`,`start_date`) WHERE "student_classroom_history"."cancelled_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `history_open_enrollment` ON `student_classroom_history` (`enrollment_id`) WHERE "student_classroom_history"."end_date" IS NULL AND "student_classroom_history"."cancelled_at" IS NULL;