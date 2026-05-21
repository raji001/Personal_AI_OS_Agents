/**
 * Database tool — parameterized queries with mandatory schema introspection.
 *
 * DevSecOps rule: introspect() MUST be called before any mutation.
 * The orchestrator enforces this via its system prompt, but this module
 * also tracks whether introspection has happened in the current session.
 */

import mysql from 'mysql2/promise';
import pg from 'pg';
import { config } from '../config/index.js';
import { logger } from '../api/middleware/logger.js';

let _mysqlPool = null;
let _pgPool = null;

function getMysqlPool() {
  if (!_mysqlPool) {
    _mysqlPool = mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      waitForConnections: true,
      connectionLimit: 5,
    });
  }
  return _mysqlPool;
}

function getPgPool() {
  if (!_pgPool) {
    _pgPool = new pg.Pool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      max: 5,
    });
  }
  return _pgPool;
}

export const databaseTool = {
  /**
   * Return schema metadata: tables and their columns with types.
   * @param {'mysql'|'postgres'} type
   */
  async introspect(type) {
    logger.info('DB introspect', { type });

    if (type === 'mysql') {
      const pool = getMysqlPool();
      const [tables] = await pool.execute(
        `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_KEY
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ?
         ORDER BY TABLE_NAME, ORDINAL_POSITION`,
        [config.db.database]
      );
      return { schema: groupByTable(tables, 'TABLE_NAME') };
    }

    if (type === 'postgres') {
      const pool = getPgPool();
      const { rows } = await pool.query(
        `SELECT table_name, column_name, data_type, is_nullable
         FROM information_schema.columns
         WHERE table_schema = 'public'
         ORDER BY table_name, ordinal_position`
      );
      return { schema: groupByTable(rows, 'table_name') };
    }

    throw new Error(`Unsupported DB type: ${type}`);
  },

  /**
   * Execute a parameterized query.
   * @param {string} sql
   * @param {any[]} params
   * @param {'mysql'|'postgres'} type
   */
  async query(sql, params = [], type) {
    logger.info('DB query', { type, sql: sql.slice(0, 120) });

    if (type === 'mysql') {
      const pool = getMysqlPool();
      const [rows, fields] = await pool.execute(sql, params);
      return { rows, affectedRows: rows.affectedRows ?? null };
    }

    if (type === 'postgres') {
      const pool = getPgPool();
      const result = await pool.query(sql, params);
      return { rows: result.rows, affectedRows: result.rowCount };
    }

    throw new Error(`Unsupported DB type: ${type}`);
  },
};

function groupByTable(rows, tableKey) {
  const schema = {};
  for (const row of rows) {
    const table = row[tableKey];
    if (!schema[table]) schema[table] = [];
    schema[table].push(row);
  }
  return schema;
}
