CREATE TABLE `platform_visitors` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`visitorId` text(36) NOT NULL,
	`firstSeenAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`lastSeenAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `platform_visitors_visitor_unique` ON `platform_visitors` (`visitorId`);