import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

type QueryMetadata = {
  affectedRows: number | null;
  insertId: unknown;
  rowCount: number | null;
  command: string;
  fields: QueryResult['fields'];
};

type LegacyQueryResult<Row extends QueryResultRow> = [Row[], QueryMetadata];

function convertPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizeResult<Row extends QueryResultRow>(
  result: QueryResult<Row>
): LegacyQueryResult<Row> {
  const firstRow = result.rows[0];
  const insertId = firstRow?.id_user
    ?? firstRow?.id_notif
    ?? firstRow?.id_kunjungan
    ?? firstRow?.id_transaksi
    ?? firstRow?.id_subscription
    ?? firstRow?.id_item
    ?? firstRow?.id_tt
    ?? null;

  return [
    result.rows,
    {
      affectedRows: result.rowCount,
      insertId,
      rowCount: result.rowCount,
      command: result.command,
      fields: result.fields,
    },
  ];
}

function wrapClient(client: PoolClient) {
  return {
    async query(sql: string, params: any[] = []) {
      return normalizeResult(await client.query(convertPlaceholders(sql), params));
    },
    async execute(sql: string, params: any[] = []) {
      return normalizeResult(await client.query(convertPlaceholders(sql), params));
    },
    beginTransaction() {
      return client.query('BEGIN');
    },
    commit() {
      return client.query('COMMIT');
    },
    rollback() {
      return client.query('ROLLBACK');
    },
    release() {
      client.release();
    },
  };
}

const pool = new Pool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'dashboard_analitik_rs',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

module.exports = {
  pool,
  query(sql: string, params: any[] = []) {
    return pool.query(convertPlaceholders(sql), params).then(normalizeResult);
  },
  execute(sql: string, params: any[] = []) {
    return pool.query(convertPlaceholders(sql), params).then(normalizeResult);
  },
  async getConnection() {
    const client = await pool.connect();
    return wrapClient(client);
  },
  end() {
    return pool.end();
  },
};

export {};
