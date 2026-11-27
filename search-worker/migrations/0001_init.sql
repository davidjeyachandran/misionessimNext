-- Search log. No IP, user agent or user identifier is stored (spec §3).
CREATE TABLE searches (
  id TEXT PRIMARY KEY,                -- uuid
  ts INTEGER NOT NULL,                -- unix ms
  site TEXT NOT NULL,                 -- site searched from: 'sim' | 'historias'
  scope TEXT NOT NULL DEFAULT 'all',  -- site filter: 'all' | 'sim' | 'historias'
  query TEXT NOT NULL,
  result_count INTEGER NOT NULL,
  top_tier INTEGER,                   -- best tier returned (1–5); NULL with no results
  top_url TEXT
);
CREATE INDEX idx_searches_ts ON searches(ts);

CREATE TABLE clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  search_id TEXT NOT NULL REFERENCES searches(id),
  ts INTEGER NOT NULL,
  url TEXT NOT NULL,
  rank INTEGER NOT NULL
);
CREATE INDEX idx_clicks_search ON clicks(search_id);
CREATE INDEX idx_clicks_ts ON clicks(ts);
