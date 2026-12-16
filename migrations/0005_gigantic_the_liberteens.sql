CREATE TABLE `community` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`submissionId` integer NOT NULL,
	`slug` text(96) NOT NULL,
	`question` text(140) NOT NULL,
	`category` text(40) NOT NULL,
	`description` text(400),
	`active` integer DEFAULT true NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `community_submission_unique` ON `community` (`submissionId`);