/**
 * 服务端 MySQL 连接池（RDS）。
 * 严禁在客户端代码中 import 本文件；连接凭据仅来自服务端环境变量。
 */
import mysql from "mysql2/promise";

let pool: mysql.Pool | null = null;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.RDS_HOST,
      port: Number(process.env.RDS_PORT || 3306),
      database: process.env.RDS_DB,
      user: process.env.RDS_USER,
      password: process.env.RDS_PWD,
      connectionLimit: 8,
      waitForConnections: true,
      // DATE/DATETIME 以字符串返回，避免时区偏移
      dateStrings: true,
      // DECIMAL 以字符串返回，统一在代码里 Number() 转换
      namedPlaceholders: false,
      charset: "utf8mb4",
    });
  }
  return pool;
}

/** SQL 参数值（mysql2 要求具体值类型，禁止隐式 any） */
export type SqlValue = string | number | boolean | null | Date;
export type SqlParams = SqlValue[];

/** 通用查询（返回行数组） */
export async function query<T = Record<string, unknown>>(
  sql: string,
  params: SqlParams = []
): Promise<T[]> {
  const [rows] = await getPool().query(sql, params);
  return rows as T[];
}

/** 通用执行（INSERT/UPDATE/DELETE），返回 affectedRows/insertId */
export async function exec(
  sql: string,
  params: SqlParams = []
): Promise<{ affectedRows: number; insertId: number }> {
  const [ret] = await getPool().execute(sql, params);
  const r = ret as mysql.ResultSetHeader;
  return { affectedRows: r.affectedRows ?? 0, insertId: Number(r.insertId ?? 0) };
}

/** 事务包装 */
export async function withTransaction<T>(
  fn: (conn: mysql.PoolConnection) => Promise<T>
): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

/** 全局参数 KV 表（shift_defs / commission_rules / 员工工资之外的少量参数），首次使用自动创建 */
export async function ensureKvTable(): Promise<void> {
  await getPool().query(
    "CREATE TABLE IF NOT EXISTS settings_kv (k VARCHAR(64) PRIMARY KEY, v JSON NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
  );
}
