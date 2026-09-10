CREATE TABLE `__new_user_profile` (
	`user_id` text PRIMARY KEY NOT NULL,
	`employee_id` text,
	`student_id` text,
	`guardian_id` text,
	FOREIGN KEY (`user_id`) REFERENCES `app_user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employee`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`guardian_id`) REFERENCES `guardian`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "user_profile_one_identity" CHECK(("__new_user_profile"."employee_id" IS NOT NULL) + ("__new_user_profile"."student_id" IS NOT NULL) + ("__new_user_profile"."guardian_id" IS NOT NULL) <= 1)
);
--> statement-breakpoint
INSERT INTO `__new_user_profile`("user_id", "employee_id", "student_id", "guardian_id") SELECT "user_id", "employee_id", NULL, NULL FROM `user_profile`;--> statement-breakpoint
DROP TABLE `user_profile`;--> statement-breakpoint
ALTER TABLE `__new_user_profile` RENAME TO `user_profile`;--> statement-breakpoint
CREATE INDEX `user_profile_employee` ON `user_profile` (`employee_id`);--> statement-breakpoint
CREATE INDEX `user_profile_student` ON `user_profile` (`student_id`);--> statement-breakpoint
CREATE INDEX `user_profile_guardian` ON `user_profile` (`guardian_id`);