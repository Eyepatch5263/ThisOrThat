CREATE TABLE `debate_arguments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pollSlug` text(96) NOT NULL,
	`editionDate` text NOT NULL,
	`participantId` text(36) NOT NULL,
	`side` text NOT NULL,
	`content` text(500) NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `question_submissions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`participantId` text(36) NOT NULL,
	`question` text(140) NOT NULL,
	`category` text(40) NOT NULL,
	`rationale` text(400),
	`status` text DEFAULT 'pending' NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settle_votes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`editionDate` text NOT NULL,
	`pollSlug` text(96) NOT NULL,
	`participantId` text(36) NOT NULL,
	`optionKey` text NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settle_votes_once_per_participant` ON `settle_votes` (`editionDate`,`pollSlug`,`participantId`);