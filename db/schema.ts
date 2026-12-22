import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core'

// Each field has its own revision chain, so marking a book read cannot undo a removal.
export const updates = sqliteTable('updates', {
 id: integer('id').primaryKey({autoIncrement:true}),
 bookKey: text('book_key').notNull(),
 field: text('field').notNull(),
 previous: integer('previous').notNull(),
 value: integer('value').notNull(),
 book: text('book'),
}, t => [uniqueIndex('change_once').on(t.bookKey,t.field,t.previous)])
