-- Roll back profile avatar + frame columns
ALTER TABLE users DROP COLUMN avatar;
ALTER TABLE users DROP COLUMN frame;
