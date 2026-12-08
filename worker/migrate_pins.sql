-- Pin chats to the top of the sidebar.
ALTER TABLE chats ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
