-- StuntingPred central database schema (PostgreSQL / Supabase)

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  nik TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'kader',        -- admin | kader | researcher
  puskesmas TEXT,
  zone TEXT DEFAULT 'all',
  active INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS toddlers (
  id SERIAL PRIMARY KEY,
  nik_balita TEXT,
  name TEXT NOT NULL,
  birth_date DATE NOT NULL,
  gender TEXT NOT NULL,
  birth_weight NUMERIC,
  birth_height NUMERIC,
  zone TEXT,
  village TEXT,
  mother_name TEXT,
  mother_age INTEGER,
  mother_height NUMERIC,
  mother_edu TEXT,
  mother_illness INTEGER DEFAULT 0,
  mother_ctps INTEGER DEFAULT 0,
  father_edu TEXT,
  family_income INTEGER,
  family_members INTEGER,
  water_source TEXT,
  toilet_type TEXT,
  waste_mgmt TEXT,
  floor_type TEXT,
  sanitation_score INTEGER,
  excl_breastfeed INTEGER DEFAULT 0,
  infection_hist INTEGER DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS measurements (
  id SERIAL PRIMARY KEY,
  toddler_id INTEGER NOT NULL REFERENCES toddlers(id) ON DELETE CASCADE,
  measure_date DATE NOT NULL,
  age_months INTEGER,
  height_cm NUMERIC,
  weight_kg NUMERIC,
  head_circ_cm NUMERIC,
  arm_circ_cm NUMERIC,
  z_score_hfa NUMERIC,
  stunting_status TEXT,
  risk_level TEXT,
  risk_prob NUMERIC,
  notes TEXT,
  intervention TEXT,
  measured_by INTEGER REFERENCES users(id),
  measured_by_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS qualitative (
  id SERIAL PRIMARY KEY,
  toddler_id INTEGER REFERENCES toddlers(id) ON DELETE SET NULL,
  respondent_code TEXT NOT NULL,
  interview_date DATE NOT NULL,
  interview_type TEXT,
  sentiment TEXT,
  theme_codes TEXT,
  food_taboo TEXT,
  decision_maker TEXT,
  breastfeed_knowledge BOOLEAN,
  stunting_knowledge TEXT,
  posyandu_freq TEXT,
  health_barriers TEXT,
  community_practices TEXT,
  cultural_beliefs TEXT,
  water_src_qual TEXT,
  toilet_usage TEXT,
  mpasi_practice TEXT,
  verbatim_notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_measurements_toddler ON measurements(toddler_id);
CREATE INDEX IF NOT EXISTS idx_toddlers_zone ON toddlers(zone);
