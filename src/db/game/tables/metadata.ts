import { sqliteTable, text } from "drizzle-orm/sqlite-core";

export const metadata = sqliteTable("metadata", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** @public A row type for this table, kept beside it like the others. */
export type Metadata = typeof metadata.$inferSelect;
