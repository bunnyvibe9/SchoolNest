CREATE TABLE `invoice_draft` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text NOT NULL,
	`student_id` text NOT NULL,
	`data` text NOT NULL,
	`snapshot` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`invoice_id` text,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `school`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`student_id`) REFERENCES `student`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoice`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "invoice_draft_state" CHECK(("invoice_draft"."status" = 'issued' AND "invoice_draft"."invoice_id" IS NOT NULL) OR ("invoice_draft"."status" IN ('draft','cancelled') AND "invoice_draft"."invoice_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `invoice_draft_school` ON `invoice_draft` (`school_id`,`updated_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_draft_issued` ON `invoice_draft` (`invoice_id`);