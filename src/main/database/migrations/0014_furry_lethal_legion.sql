CREATE TABLE `timetable_exception` (
	`id` text PRIMARY KEY NOT NULL,
	`timetable_id` text NOT NULL,
	`date` text NOT NULL,
	`mode` text NOT NULL,
	`start_time` text,
	`end_time` text,
	`reason` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`timetable_id`) REFERENCES `timetable`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "timetable_exception_mode" CHECK("timetable_exception"."mode" IN ('cancel','override','restore')),
	CONSTRAINT "timetable_exception_reason" CHECK(length(trim("timetable_exception"."reason")) BETWEEN 1 AND 1000),
	CONSTRAINT "timetable_exception_times" CHECK(("timetable_exception"."mode" != 'override' AND "timetable_exception"."start_time" IS NULL AND "timetable_exception"."end_time" IS NULL) OR ("timetable_exception"."mode" = 'override' AND "timetable_exception"."start_time" IS NOT NULL AND "timetable_exception"."end_time" IS NOT NULL AND length("timetable_exception"."start_time") = 5 AND length("timetable_exception"."end_time") = 5 AND "timetable_exception"."start_time" GLOB '[0-2][0-9]:[0-5][0-9]' AND "timetable_exception"."end_time" GLOB '[0-2][0-9]:[0-5][0-9]' AND "timetable_exception"."start_time" < "timetable_exception"."end_time" AND "timetable_exception"."end_time" < '24:00'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `timetable_exception_slot_date` ON `timetable_exception` (`timetable_id`,`date`);--> statement-breakpoint
CREATE INDEX `timetable_exception_date` ON `timetable_exception` (`date`);