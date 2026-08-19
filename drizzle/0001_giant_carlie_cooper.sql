CREATE TABLE `integration_cursors` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `message_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`recommendation_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`channel` text DEFAULT 'TELEGRAM' NOT NULL,
	`scheduled_for` text NOT NULL,
	`timezone` text DEFAULT 'America/Sao_Paulo' NOT NULL,
	`status` text DEFAULT 'SCHEDULED' NOT NULL,
	`message_snapshot` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`sent_message_id` text,
	`sent_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`recommendation_id`) REFERENCES `recommendations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `message_schedules_due_idx` ON `message_schedules` (`status`,`scheduled_for`);--> statement-breakpoint
CREATE INDEX `message_schedules_recommendation_idx` ON `message_schedules` (`recommendation_id`);--> statement-breakpoint
CREATE INDEX `message_schedules_customer_idx` ON `message_schedules` (`customer_id`,`created_at`);