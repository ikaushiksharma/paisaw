CREATE TABLE "reminders" (
	"from_user" text NOT NULL,
	"to_user" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_from_user_to_user_pk" PRIMARY KEY("from_user","to_user")
);
--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_from_user_users_id_fk" FOREIGN KEY ("from_user") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_to_user_users_id_fk" FOREIGN KEY ("to_user") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;