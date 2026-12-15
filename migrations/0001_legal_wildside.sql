CREATE TABLE `argument_reactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`argumentId` integer NOT NULL,
	`participantId` text(36) NOT NULL,
	`reaction` text NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `argument_reactions_once_per_participant` ON `argument_reactions` (`argumentId`,`participantId`);