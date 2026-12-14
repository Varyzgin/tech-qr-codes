CREATE SEQUENCE IF NOT EXISTS inventory_number_seq;
CREATE TABLE IF NOT EXISTS labels (
 id text PRIMARY KEY,
 kind text NOT NULL CHECK (kind IN ('room','computer','monitor','printer')),
 issued_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rooms (
 id text PRIMARY KEY REFERENCES labels(id),
 building text NOT NULL CHECK (length(trim(building)) > 0),
 floor text NOT NULL CHECK (length(trim(floor)) > 0),
 department text NOT NULL DEFAULT '', name text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS printers (
 id text PRIMARY KEY REFERENCES labels(id),
 room_id text REFERENCES rooms(id), model text NOT NULL DEFAULT '', is_mfu boolean NOT NULL DEFAULT false,
 inventory_number text NOT NULL DEFAULT '', responsible text NOT NULL DEFAULT '', condition text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS computers (
 id text PRIMARY KEY REFERENCES labels(id),
 room_id text REFERENCES rooms(id), default_printer_id text REFERENCES printers(id),
 inventory_number text NOT NULL DEFAULT '', responsible text NOT NULL DEFAULT '', condition text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
 hostname text NOT NULL DEFAULT '', manufacturer text NOT NULL DEFAULT '', model text NOT NULL DEFAULT '', serial_number text NOT NULL DEFAULT '',
 os text NOT NULL DEFAULT '', cpu text NOT NULL DEFAULT '', memory_gb text NOT NULL DEFAULT '', storage text NOT NULL DEFAULT '',
 report jsonb, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS monitors (
 id text PRIMARY KEY REFERENCES labels(id), computer_id text REFERENCES computers(id),
 manufacturer text NOT NULL DEFAULT '', model text NOT NULL DEFAULT '', serial_number text NOT NULL DEFAULT '',
 inventory_number text NOT NULL DEFAULT '', responsible text NOT NULL DEFAULT '', condition text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT ''
);

ALTER TABLE computers ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;
