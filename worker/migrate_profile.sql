-- Profile avatar + animated frame selection
ALTER TABLE users ADD COLUMN avatar TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN frame TEXT NOT NULL DEFAULT '';
