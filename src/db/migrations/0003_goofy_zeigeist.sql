CREATE TABLE `formas_pago` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_email` text NOT NULL,
	`nombre` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `formas_pago_user_nombre_uidx` ON `formas_pago` (`user_email`,`nombre`);