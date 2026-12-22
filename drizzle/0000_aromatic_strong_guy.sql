CREATE TABLE `updates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_key` text NOT NULL,
	`field` text NOT NULL,
	`previous` integer NOT NULL,
	`value` integer NOT NULL,
	`book` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `change_once` ON `updates` (`book_key`,`field`,`previous`);