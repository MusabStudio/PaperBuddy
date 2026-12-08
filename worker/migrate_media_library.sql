-- Media library: store images and documents in one table.
ALTER TABLE chat_images ADD COLUMN kind TEXT NOT NULL DEFAULT 'image';
ALTER TABLE chat_images ADD COLUMN file_id TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_images ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_images ADD COLUMN pages INTEGER NOT NULL DEFAULT 0;
