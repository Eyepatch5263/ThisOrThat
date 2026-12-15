CREATE TABLE `today_questions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question` text(140) NOT NULL,
	`category` text(40) NOT NULL,
	`description` text(400),
	`yesLabel` text(80) DEFAULT 'Yes' NOT NULL,
	`noLabel` text(80) DEFAULT 'No' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
