-- Profile appearance: banner, chat background and the exclusive decoration flag.
ALTER TABLE users ADD COLUMN banner TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN chat_bg TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;
