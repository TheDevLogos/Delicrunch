'use strict';

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('./index');

async function migrate() {
  try {
    const sqlPath = path.join(__dirname, 'migrations', '20261209_stripe_connect_direct.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    await pool.query(sql);
    console.log('Stripe Connect Direct migration applied.');
  } catch (error) {
    console.error('Stripe Connect Direct migration failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
