-- Optional: the Worker (2.3+) applies this automatically on its first run.
-- To run it by hand: Cloudflare dashboard > D1 > your database > Console.
-- "duplicate column name: details" means it is already applied.
ALTER TABLE reminders ADD COLUMN details TEXT;
