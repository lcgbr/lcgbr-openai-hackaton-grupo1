CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`action` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_events_entity_idx` ON `audit_events` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_events_occurred_idx` ON `audit_events` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `channel_identities` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`channel` text NOT NULL,
	`external_user_id` text NOT NULL,
	`external_chat_id` text NOT NULL,
	`username` text,
	`linked_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `channel_identities_channel_user_uq` ON `channel_identities` (`channel`,`external_user_id`);--> statement-breakpoint
CREATE INDEX `channel_identities_customer_idx` ON `channel_identities` (`customer_id`);--> statement-breakpoint
CREATE INDEX `channel_identities_chat_idx` ON `channel_identities` (`channel`,`external_chat_id`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`synthetic` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `customers_display_name_idx` ON `customers` (`display_name`);--> statement-breakpoint
CREATE TABLE `engagement_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`score` real NOT NULL,
	`components` text NOT NULL,
	`calculated_at` text NOT NULL,
	`version` text NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `engagement_snapshots_customer_date_idx` ON `engagement_snapshots` (`customer_id`,`calculated_at`);--> statement-breakpoint
CREATE INDEX `engagement_snapshots_score_idx` ON `engagement_snapshots` (`score`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`type` text NOT NULL,
	`source` text NOT NULL,
	`external_id` text,
	`payload` text DEFAULT '{}' NOT NULL,
	`occurred_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `events_customer_occurred_idx` ON `events` (`customer_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `events_type_occurred_idx` ON `events` (`type`,`occurred_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `events_source_external_uq` ON `events` (`source`,`external_id`);--> statement-breakpoint
CREATE TABLE `menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`sku` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`price_cents` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `menu_items_sku_uq` ON `menu_items` (`sku`);--> statement-breakpoint
CREATE INDEX `menu_items_category_active_idx` ON `menu_items` (`category`,`active`);--> statement-breakpoint
CREATE TABLE `nba_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`top_n` integer NOT NULL,
	`model` text NOT NULL,
	`source` text DEFAULT 'openai' NOT NULL,
	`response_id` text,
	`prompt_version` text NOT NULL,
	`status` text NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`error` text,
	`metadata` text DEFAULT '{}' NOT NULL,
	`started_at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE INDEX `nba_runs_started_idx` ON `nba_runs` (`started_at`);--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`menu_item_id` text NOT NULL,
	`name_snapshot` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_cents` integer NOT NULL,
	`customizations` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`menu_item_id`) REFERENCES `menu_items`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `order_items_order_idx` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_items_menu_item_idx` ON `order_items` (`menu_item_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`status` text NOT NULL,
	`channel` text NOT NULL,
	`external_reference` text,
	`subtotal_cents` integer NOT NULL,
	`total_cents` integer NOT NULL,
	`address_label` text,
	`notes` text,
	`placed_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `orders_customer_placed_idx` ON `orders` (`customer_id`,`placed_at`);--> statement-breakpoint
CREATE INDEX `orders_status_placed_idx` ON `orders` (`status`,`placed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_channel_external_uq` ON `orders` (`channel`,`external_reference`);--> statement-breakpoint
CREATE TABLE `profile_facts` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`type` text NOT NULL,
	`value` text NOT NULL,
	`value_text` text,
	`source_event_id` text,
	`confidence` real DEFAULT 1 NOT NULL,
	`explicit` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`recorded_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `profile_facts_customer_type_idx` ON `profile_facts` (`customer_id`,`type`);--> statement-breakpoint
CREATE INDEX `profile_facts_source_event_idx` ON `profile_facts` (`source_event_id`);--> statement-breakpoint
CREATE TABLE `recommendations` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`nba_run_id` text NOT NULL,
	`action_type` text NOT NULL,
	`target_order_id` text,
	`result_order_id` text,
	`product_ids` text DEFAULT '[]' NOT NULL,
	`evidence_event_ids` text DEFAULT '[]' NOT NULL,
	`timing` text NOT NULL,
	`rationale` text NOT NULL,
	`message` text,
	`status` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`nba_run_id`) REFERENCES `nba_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`result_order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `recommendations_run_idx` ON `recommendations` (`nba_run_id`);--> statement-breakpoint
CREATE INDEX `recommendations_customer_status_idx` ON `recommendations` (`customer_id`,`status`);