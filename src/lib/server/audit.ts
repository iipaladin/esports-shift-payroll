/** 服务端操作留痕：写 audit_log。actor 暂固定「店长」。 */
import { getPool } from "./db";

export const AUDIT_ACTOR = "店长";

export async function audit(
  action: string,
  targetTable: string,
  targetId: string | number,
  detail: { before?: unknown; after?: unknown; note?: string }
): Promise<void> {
  try {
    await getPool().execute(
      "INSERT INTO audit_log (actor, action, target_table, target_id, detail) VALUES (?,?,?,?,?)",
      [AUDIT_ACTOR, action, targetTable, String(targetId), JSON.stringify(detail)]
    );
  } catch (e) {
    // 留痕失败不阻断业务，但打印日志
    console.error("[audit_log] 写入失败:", (e as Error).message);
  }
}
