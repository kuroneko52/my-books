ALTER TABLE posts ADD COLUMN cover_image TEXT;
ALTER TABLE posts ADD COLUMN preview_title TEXT;
ALTER TABLE posts ADD COLUMN preview_description TEXT;
ALTER TABLE posts ADD COLUMN preview_url TEXT;

CREATE INDEX IF NOT EXISTS posts_preview_url_idx ON posts(preview_url);
