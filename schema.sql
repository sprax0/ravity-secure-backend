CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('operator', 'special', 'admin')),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prices (
  produttore TEXT NOT NULL,
  materiale TEXT NOT NULL,
  grana TEXT NOT NULL,
  prezzo_mq NUMERIC(12,4) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (produttore, materiale, grana)
);

CREATE TABLE IF NOT EXISTS special_prices (
  produttore TEXT NOT NULL,
  materiale TEXT NOT NULL,
  grana TEXT NOT NULL,
  prezzo_mq NUMERIC(12,4) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (produttore, materiale, grana)
);

CREATE TABLE IF NOT EXISTS flapwheel_prices (
  materiale TEXT NOT NULL,
  diametro TEXT NOT NULL,
  altezza TEXT NOT NULL,
  grana TEXT NOT NULL,
  prezzo_unit NUMERIC(12,4) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (materiale, diametro, altezza, grana)
);

CREATE TABLE IF NOT EXISTS spiralband_prices (
  materiale TEXT NOT NULL,
  grana TEXT NOT NULL,
  misura TEXT NOT NULL,
  prezzo_unit NUMERIC(12,4) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (materiale, grana, misura)
);

CREATE INDEX IF NOT EXISTS idx_prices_material ON prices (produttore, materiale);
CREATE INDEX IF NOT EXISTS idx_special_prices_material ON special_prices (produttore, materiale);
CREATE INDEX IF NOT EXISTS idx_flap_material ON flapwheel_prices (materiale, diametro, altezza);
CREATE INDEX IF NOT EXISTS idx_spiral_material ON spiralband_prices (materiale, grana);
