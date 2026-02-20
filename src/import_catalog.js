import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { pool } from './db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sourcePath = process.argv[2] || path.resolve(__dirname, '../../../catalogo_dati.js');

const raw = fs.readFileSync(sourcePath, 'utf8');
const code = `${raw}\nmodule.exports = { catalogData, specialPriceData };`;
const sandbox = { module: { exports: {} }, exports: {} };
vm.runInNewContext(code, sandbox, { timeout: 30000 });

const { catalogData, specialPriceData } = sandbox.module.exports;
if (!catalogData) throw new Error('catalogData not found');

function isObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function* iterateStandardPrices() {
  for (const [produttore, materials] of Object.entries(catalogData)) {
    if (!isObject(materials)) continue;
    if (produttore === 'ruoteLamellariPerno' || produttore === 'spiralband') continue;
    for (const [materiale, grits] of Object.entries(materials)) {
      if (!isObject(grits)) continue;
      for (const [grana, prezzo] of Object.entries(grits)) {
        if (typeof prezzo === 'number' && Number.isFinite(prezzo)) {
          yield { produttore, materiale, grana: String(grana), prezzo_mq: prezzo };
        }
      }
    }
  }
}

function* iterateSpecialPrices() {
  if (!isObject(specialPriceData)) return;
  for (const [produttore, materials] of Object.entries(specialPriceData)) {
    if (!isObject(materials)) continue;
    for (const [materiale, grits] of Object.entries(materials)) {
      if (!isObject(grits)) continue;
      for (const [grana, prezzo] of Object.entries(grits)) {
        if (typeof prezzo === 'number' && Number.isFinite(prezzo)) {
          yield { produttore, materiale, grana: String(grana), prezzo_mq: prezzo };
        }
      }
    }
  }
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const r of iterateStandardPrices()) {
      await client.query(
        `INSERT INTO prices (produttore, materiale, grana, prezzo_mq)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (produttore, materiale, grana)
         DO UPDATE SET prezzo_mq = EXCLUDED.prezzo_mq, updated_at = NOW()`,
        [r.produttore, r.materiale, r.grana, r.prezzo_mq]
      );
    }

    for (const r of iterateSpecialPrices()) {
      await client.query(
        `INSERT INTO special_prices (produttore, materiale, grana, prezzo_mq)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (produttore, materiale, grana)
         DO UPDATE SET prezzo_mq = EXCLUDED.prezzo_mq, updated_at = NOW()`,
        [r.produttore, r.materiale, r.grana, r.prezzo_mq]
      );
    }

    await client.query('COMMIT');
    process.stdout.write('Import completed.\n');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  process.stderr.write(`Import failed: ${err.message}\n`);
  process.exit(1);
});
