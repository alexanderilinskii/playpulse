CREATE TABLE games (
  slug TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  updated INTEGER NOT NULL,
  record TEXT NOT NULL CHECK(json_valid(record))
);
--> statement-breakpoint
CREATE INDEX by_day ON games(day);
--> statement-breakpoint
CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  trigger TEXT NOT NULL,
  source TEXT NOT NULL,
  started INTEGER NOT NULL,
  heartbeat INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  queue TEXT,
  log TEXT NOT NULL DEFAULT '[]',
  lease TEXT,
  expires INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX one_active ON runs(status) WHERE status='running';
--> statement-breakpoint
CREATE INDEX recent_runs ON runs(started DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX hourly ON runs(started / 3600000) WHERE trigger='schedule';
