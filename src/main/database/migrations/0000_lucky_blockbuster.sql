CREATE TABLE `academic_year` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`is_current` integer DEFAULT false NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "academic_year_dates" CHECK("academic_year"."start_date" <= "academic_year"."end_date"),
	CONSTRAINT "academic_year_booleans" CHECK("academic_year"."active" IN (0,1) AND "academic_year"."is_current" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `academic_year_school_name` ON `academic_year` (`school_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `academic_year_current` ON `academic_year` (`school_id`) WHERE "academic_year"."is_current" = 1;--> statement-breakpoint
CREATE TABLE `semester` (
	`id` text PRIMARY KEY NOT NULL,
	`academic_year_id` text NOT NULL,
	`name` text NOT NULL,
	`term_no` integer NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`is_current` integer DEFAULT false NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`academic_year_id`) REFERENCES `academic_year`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "semester_dates" CHECK("semester"."start_date" <= "semester"."end_date"),
	CONSTRAINT "semester_term_positive" CHECK("semester"."term_no" > 0),
	CONSTRAINT "semester_booleans" CHECK("semester"."active" IN (0,1) AND "semester"."is_current" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `semester_year_term` ON `semester` (`academic_year_id`,`term_no`);--> statement-breakpoint
CREATE UNIQUE INDEX `semester_current` ON `semester` (`academic_year_id`) WHERE "semester"."is_current" = 1;--> statement-breakpoint
CREATE TABLE `app_user` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`username` text NOT NULL,
	`email` text,
	`password_hash` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`last_login_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "app_user_active" CHECK("app_user"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_user_username` ON `app_user` (lower("username"));--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`old_data` text,
	`new_data` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `app_user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `audit_log_created_at` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `permission` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `role` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_school_code` ON `role` (`school_id`,`code`);--> statement-breakpoint
CREATE TABLE `role_permission` (
	`role_id` text NOT NULL,
	`permission_code` text NOT NULL,
	`scope` text NOT NULL,
	PRIMARY KEY(`role_id`, `permission_code`),
	FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`permission_code`) REFERENCES `permission`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "permission_scope" CHECK("role_permission"."scope" IN ('school','assigned','own'))
);
--> statement-breakpoint
CREATE TABLE `user_role` (
	`user_id` text NOT NULL,
	`role_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `role_id`),
	FOREIGN KEY (`user_id`) REFERENCES `app_user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE TABLE `app_setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `school` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name_th` text NOT NULL,
	`name_en` text,
	`address` text,
	`phone` text,
	`email` text,
	`logo_url` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "school_active_check" CHECK("school"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_code_unique` ON `school` (`code`);