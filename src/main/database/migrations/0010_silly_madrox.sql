CREATE TABLE `fee_type` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`default_amount` real NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "fee_amount" CHECK("fee_type"."default_amount" >= 0 AND "fee_type"."default_amount" <= 999999999.99),
	CONSTRAINT "fee_active" CHECK("fee_type"."active" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fee_school_code` ON `fee_type` (`school_id`,`code`);--> statement-breakpoint
CREATE TABLE `invoice` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`student_id` text NOT NULL,
	`request_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`number` text NOT NULL,
	`student_code` text NOT NULL,
	`student_name` text NOT NULL,
	`school_name` text NOT NULL,
	`school_address` text NOT NULL,
	`issue_date` text NOT NULL,
	`due_date` text NOT NULL,
	`note` text NOT NULL,
	`subtotal` real NOT NULL,
	`discount` real NOT NULL,
	`total` real NOT NULL,
	`status` text DEFAULT 'issued' NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "invoice_status" CHECK("invoice"."status" IN ('issued','cancelled')),
	CONSTRAINT "invoice_money" CHECK("invoice"."subtotal" BETWEEN 0 AND 999999999.99 AND "invoice"."discount" BETWEEN 0 AND "invoice"."subtotal" AND "invoice"."total" BETWEEN 0 AND 999999999.99),
	CONSTRAINT "invoice_dates" CHECK("invoice"."due_date" >= "invoice"."issue_date")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_school_number` ON `invoice` (`school_id`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_request` ON `invoice` (`school_id`,`request_id`);--> statement-breakpoint
CREATE INDEX `invoice_student` ON `invoice` (`student_id`,`issue_date`);--> statement-breakpoint
CREATE INDEX `invoice_school_date` ON `invoice` (`school_id`,`issue_date`);--> statement-breakpoint
CREATE TABLE `invoice_item` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_id` text NOT NULL,
	`fee_type_id` text NOT NULL,
	`sort_order` integer NOT NULL,
	`fee_code` text NOT NULL,
	`fee_name` text NOT NULL,
	`description` text NOT NULL,
	`quantity` real NOT NULL,
	`unit_price` real NOT NULL,
	`amount` real NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoice`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`fee_type_id`) REFERENCES `fee_type`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "invoice_item_money" CHECK("invoice_item"."quantity" > 0 AND "invoice_item"."quantity" <= 999999.999 AND "invoice_item"."unit_price" BETWEEN 0 AND 999999999.99 AND "invoice_item"."amount" BETWEEN 0 AND 999999999.99)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_item_order` ON `invoice_item` (`invoice_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `invoice_number_counter` (
	`school_id` text NOT NULL,
	`year` integer NOT NULL,
	`sequence` integer NOT NULL,
	PRIMARY KEY(`school_id`, `year`),
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "invoice_sequence" CHECK("invoice_number_counter"."sequence" BETWEEN 1 AND 999999999 AND "invoice_number_counter"."sequence" = CAST("invoice_number_counter"."sequence" AS INTEGER)),
	CONSTRAINT "invoice_counter_year" CHECK("invoice_number_counter"."year" BETWEEN 1 AND 9999 AND "invoice_number_counter"."year" = CAST("invoice_number_counter"."year" AS INTEGER))
);
