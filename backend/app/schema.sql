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
 connection_type text NOT NULL DEFAULT '', ip_address text NOT NULL DEFAULT '', is_shared boolean NOT NULL DEFAULT false, shared_computer_id text,
 inventory_number text NOT NULL DEFAULT '', responsible text NOT NULL DEFAULT '', condition text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS computers (
 id text PRIMARY KEY REFERENCES labels(id),
 room_id text REFERENCES rooms(id),
 default_printer_id text REFERENCES printers(id),
 inventory_number text NOT NULL DEFAULT '',
 responsible text NOT NULL DEFAULT '',
 condition text NOT NULL DEFAULT '',
 hostname text NOT NULL DEFAULT '',
 model text NOT NULL DEFAULT '',
 serial_number text NOT NULL DEFAULT '',
 memory_total_bytes text NOT NULL DEFAULT '',
 motherboard_manufacturer text NOT NULL DEFAULT '',
 motherboard_model text NOT NULL DEFAULT '',
 motherboard_serial_number text NOT NULL DEFAULT '',
 operating_system_name text NOT NULL DEFAULT '',
 operating_system_version text NOT NULL DEFAULT '',
 operating_system_architecture text NOT NULL DEFAULT '',
 processors_model text NOT NULL DEFAULT '',
 processors_cores text NOT NULL DEFAULT '',
 processors_max_speed_mhz text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS monitors (
 id text PRIMARY KEY REFERENCES labels(id), computer_id text REFERENCES computers(id),
 manufacturer text NOT NULL DEFAULT '', model text NOT NULL DEFAULT '', serial_number text NOT NULL DEFAULT '',
 inventory_number text NOT NULL DEFAULT '', responsible text NOT NULL DEFAULT '', condition text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT ''
);


CREATE TABLE IF NOT EXISTS computer_memory_modules (
 computer_id text NOT NULL REFERENCES computers(id) ON DELETE CASCADE,
 position integer NOT NULL,
 "slot" text NOT NULL DEFAULT '',
 "capacity_bytes" text NOT NULL DEFAULT '',
 "smbios_type" text NOT NULL DEFAULT '',
 "rated_speed_mts" text NOT NULL DEFAULT '',
 PRIMARY KEY(computer_id, position)
);

CREATE TABLE IF NOT EXISTS computer_storage (
 computer_id text NOT NULL REFERENCES computers(id) ON DELETE CASCADE,
 position integer NOT NULL,
 "model" text NOT NULL DEFAULT '',
 "capacity_bytes" text NOT NULL DEFAULT '',
 "interface" text NOT NULL DEFAULT '',
 "media_type" text NOT NULL DEFAULT '',
 "health" text NOT NULL DEFAULT '',
 "power_on_hours" text NOT NULL DEFAULT '',
 PRIMARY KEY(computer_id, position)
);

CREATE TABLE IF NOT EXISTS computer_graphics (
 computer_id text NOT NULL REFERENCES computers(id) ON DELETE CASCADE,
 position integer NOT NULL,
 "model" text NOT NULL DEFAULT '',
 "gpu_type" text NOT NULL DEFAULT '',
 PRIMARY KEY(computer_id, position)
);

CREATE TABLE IF NOT EXISTS computer_monitors (
 computer_id text NOT NULL REFERENCES computers(id) ON DELETE CASCADE,
 position integer NOT NULL,
 "manufacturer" text NOT NULL DEFAULT '',
 "model" text NOT NULL DEFAULT '',
 "serial_number" text NOT NULL DEFAULT '',
 "active" text NOT NULL DEFAULT '',
 PRIMARY KEY(computer_id, position)
);

CREATE TABLE IF NOT EXISTS computer_network (
 computer_id text NOT NULL REFERENCES computers(id) ON DELETE CASCADE,
 position integer NOT NULL,
 "name" text NOT NULL DEFAULT '',
 "mac_address" text NOT NULL DEFAULT '',
 "address" text NOT NULL DEFAULT '',
 "subnet_mask" text NOT NULL DEFAULT '',
 "connection_type" text NOT NULL DEFAULT '',
 "status" text NOT NULL DEFAULT '',
 PRIMARY KEY(computer_id, position)
);

ALTER TABLE printers ADD COLUMN IF NOT EXISTS connection_type text NOT NULL DEFAULT '';
ALTER TABLE printers ADD COLUMN IF NOT EXISTS ip_address text NOT NULL DEFAULT '';
ALTER TABLE printers ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT false;
ALTER TABLE printers ADD COLUMN IF NOT EXISTS shared_computer_id text;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'printers_shared_computer_id_fkey' AND conrelid = 'printers'::regclass) THEN
  ALTER TABLE printers ADD CONSTRAINT printers_shared_computer_id_fkey FOREIGN KEY (shared_computer_id) REFERENCES computers(id);
 END IF;
END $$;
