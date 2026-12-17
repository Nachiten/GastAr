CREATE TABLE `templates_carga_rapida` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_email` text NOT NULL,
	`label` text NOT NULL,
	`descripcion` text NOT NULL,
	`categoria` text DEFAULT '' NOT NULL,
	`forma_pago` text DEFAULT 'MP' NOT NULL,
	`tipo` text DEFAULT 'variable' NOT NULL,
	`es_negativo` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `templates_carga_rapida_user_label_uidx` ON `templates_carga_rapida` (`user_email`,`label`);