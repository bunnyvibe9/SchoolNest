CREATE TABLE `timetable` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "timetable_weekday" CHECK("timetable"."weekday" IN (1,2,3,4,5,6,7)),
	CONSTRAINT "timetable_active" CHECK("timetable"."active" IN (0,1)),
	CONSTRAINT "timetable_times" CHECK(length("timetable"."start_time") = 5 AND length("timetable"."end_time") = 5 AND "timetable"."start_time" GLOB '[0-2][0-9]:[0-5][0-9]' AND "timetable"."end_time" GLOB '[0-2][0-9]:[0-5][0-9]' AND "timetable"."start_time" < "timetable"."end_time" AND "timetable"."end_time" < '24:00')
);
--> statement-breakpoint
CREATE INDEX `timetable_course` ON `timetable` (`course_id`);--> statement-breakpoint
CREATE INDEX `timetable_day_time` ON `timetable` (`weekday`,`start_time`,`end_time`);