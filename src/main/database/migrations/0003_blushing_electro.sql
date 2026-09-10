CREATE TABLE `user_profile` (
	`user_id` text PRIMARY KEY NOT NULL,
	`employee_id` text,
	FOREIGN KEY (`user_id`) REFERENCES `app_user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employee`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `user_profile_employee` ON `user_profile` (`employee_id`);