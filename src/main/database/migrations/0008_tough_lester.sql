CREATE TABLE `assessment` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`max_score` real NOT NULL,
	`weight` real NOT NULL,
	`sort_order` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "assessment_max_score" CHECK("assessment"."max_score" > 0 AND "assessment"."max_score" <= 10000),
	CONSTRAINT "assessment_weight" CHECK("assessment"."weight" > 0 AND "assessment"."weight" <= 100),
	CONSTRAINT "assessment_sort_order" CHECK("assessment"."sort_order" >= 0 AND "assessment"."sort_order" <= 10000),
	CONSTRAINT "assessment_active" CHECK("assessment"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assessment_course_name` ON `assessment` (`course_id`,`name`);--> statement-breakpoint
CREATE INDEX `assessment_course_order` ON `assessment` (`course_id`,`sort_order`);