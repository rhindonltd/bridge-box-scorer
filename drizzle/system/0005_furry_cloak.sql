ALTER TABLE `loginsessions` ADD `last_used_at` text;
--> statement-breakpoint
-- Existing sessions start their idle clock at the upgrade, so nobody is signed out by it.
UPDATE `loginsessions` SET `last_used_at` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
