CREATE TABLE `gastos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_email` text NOT NULL,
	`periodo` text NOT NULL,
	`precio_centavos` integer NOT NULL,
	`dia` text,
	`descripcion` text NOT NULL,
	`categoria` text DEFAULT '' NOT NULL,
	`forma_pago` text DEFAULT 'MP' NOT NULL,
	`tipo` text NOT NULL,
	`tarjeta_id` integer,
	`estado` text NOT NULL,
	`es_estimado` integer DEFAULT false NOT NULL,
	`cuota_actual` integer,
	`cuota_total` integer,
	`regla_origen_id` integer,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`tarjeta_id`) REFERENCES `tarjetas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_email`,`periodo`) REFERENCES `periodos`(`user_email`,`periodo`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gastos_user_periodo_idx` ON `gastos` (`user_email`,`periodo`);--> statement-breakpoint
CREATE TABLE `gastos_fijos_maestro` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_email` text NOT NULL,
	`nombre` text NOT NULL,
	`monto_centavos` integer NOT NULL,
	`categoria` text DEFAULT '' NOT NULL,
	`tipo` text NOT NULL,
	`frecuencia` text NOT NULL,
	`dia_semana` integer,
	`dia_mes` integer,
	`cantidad_mensual` integer,
	`activo` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE INDEX `gastos_fijos_maestro_user_idx` ON `gastos_fijos_maestro` (`user_email`);--> statement-breakpoint
CREATE TABLE `periodos` (
	`user_email` text NOT NULL,
	`periodo` text NOT NULL,
	`saldo_inicial_centavos` integer NOT NULL,
	`sueldo_centavos` integer NOT NULL,
	`presupuesto_semanal_centavos` integer DEFAULT 20000000 NOT NULL,
	`cerrado` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	PRIMARY KEY(`user_email`, `periodo`)
);
--> statement-breakpoint
CREATE TABLE `saldos_reales` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_email` text NOT NULL,
	`periodo` text NOT NULL,
	`cuenta` text NOT NULL,
	`monto_centavos` integer NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`user_email`,`periodo`) REFERENCES `periodos`(`user_email`,`periodo`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `saldos_reales_user_periodo_cuenta_uidx` ON `saldos_reales` (`user_email`,`periodo`,`cuenta`);--> statement-breakpoint
CREATE TABLE `suscripciones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_email` text NOT NULL,
	`nombre` text NOT NULL,
	`monto_centavos` integer NOT NULL,
	`moneda` text NOT NULL,
	`estado` text DEFAULT 'activa' NOT NULL,
	`frecuencia` text NOT NULL,
	`dia_renovacion` integer NOT NULL,
	`mes_renovacion` integer
);
--> statement-breakpoint
CREATE INDEX `suscripciones_user_idx` ON `suscripciones` (`user_email`);--> statement-breakpoint
CREATE TABLE `tarjetas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_email` text NOT NULL,
	`nombre` text NOT NULL,
	`es_tercero` integer DEFAULT false NOT NULL,
	`activa` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tarjetas_user_nombre_uidx` ON `tarjetas` (`user_email`,`nombre`);