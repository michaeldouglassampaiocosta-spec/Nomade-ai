import { pgTable, text, timestamp } from 'drizzle-orm/pg-core'

export const memoryBackups = pgTable('memory_backups', {
  ownerId: text('owner_id').primaryKey(),
  encryptedBackup: text('encrypted_backup').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})
