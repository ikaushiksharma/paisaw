CREATE TABLE "bill_photos" (
	"expense_id" uuid PRIMARY KEY NOT NULL,
	"id" uuid NOT NULL,
	"jpeg" "bytea" NOT NULL,
	CONSTRAINT "bill_photos_id_unique" UNIQUE("id")
);
--> statement-breakpoint
ALTER TABLE "bill_photos" ADD CONSTRAINT "bill_photos_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;