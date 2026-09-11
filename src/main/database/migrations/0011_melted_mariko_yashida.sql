CREATE TABLE `payment` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`student_id` text NOT NULL,
	`student_code` text NOT NULL,
	`student_name` text NOT NULL,
	`request_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`number` text NOT NULL,
	`date` text NOT NULL,
	`method` text NOT NULL,
	`reference` text NOT NULL,
	`note` text NOT NULL,
	`amount` real NOT NULL,
	`status` text DEFAULT 'posted' NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "payment_amount" CHECK("payment"."amount" > 0 AND "payment"."amount" <= 999999999.99),
	CONSTRAINT "payment_status" CHECK("payment"."status" IN ('posted','cancelled')),
	CONSTRAINT "payment_method" CHECK("payment"."method" IN ('cash','transfer','card'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_request` ON `payment` (`school_id`,`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `payment_number` ON `payment` (`school_id`,`number`);--> statement-breakpoint
CREATE INDEX `payment_school_date` ON `payment` (`school_id`,`date`);--> statement-breakpoint
CREATE INDEX `payment_student` ON `payment` (`student_id`);--> statement-breakpoint
CREATE TABLE `payment_allocation` (
	`payment_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`invoice_number` text NOT NULL,
	`amount` real NOT NULL,
	PRIMARY KEY(`payment_id`, `invoice_id`),
	FOREIGN KEY (`payment_id`) REFERENCES `payment`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoice`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "allocation_amount" CHECK("payment_allocation"."amount" > 0 AND "payment_allocation"."amount" <= 999999999.99)
);
--> statement-breakpoint
CREATE INDEX `payment_allocation_invoice` ON `payment_allocation` (`invoice_id`);--> statement-breakpoint
CREATE TABLE `payment_number_counter` (
	`school_id` text NOT NULL,
	`year` integer NOT NULL,
	`sequence` integer NOT NULL,
	PRIMARY KEY(`school_id`, `year`),
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "payment_counter_year" CHECK("payment_number_counter"."year" BETWEEN 1 AND 9999 AND "payment_number_counter"."year" = CAST("payment_number_counter"."year" AS INTEGER)),
	CONSTRAINT "payment_sequence" CHECK("payment_number_counter"."sequence" BETWEEN 1 AND 999999999 AND "payment_number_counter"."sequence" = CAST("payment_number_counter"."sequence" AS INTEGER))
);
