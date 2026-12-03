import { app, type HttpRequest, type InvocationContext } from "@azure/functions";
import { getAuthenticatedAccount } from "../lib/auth.js";
import { getPool } from "../lib/db.js";
import { isRecord, jsonResponse, readJson } from "../lib/http.js";

const MAX_DATA_BYTES = 8 * 1024 * 1024;

async function handleGetData(request: HttpRequest, context: InvocationContext) {
  try {
    const account = await getAuthenticatedAccount(request);
    if (!account) {
      return jsonResponse(401, { error: "로그인이 필요합니다." });
    }

    const result = await getPool().query<{ payload: unknown; revision: string }>(
      "SELECT payload, revision FROM account_data WHERE account_id = $1",
      [account.id],
    );
    if (!result.rows[0]) {
      return jsonResponse(404, { error: "계정 데이터를 찾지 못했습니다." });
    }

    return jsonResponse(200, { data: result.rows[0].payload, revision: Number(result.rows[0].revision) });
  } catch (error) {
    context.error("Account data read failed.", error);
    return jsonResponse(500, { error: "가계부 데이터를 불러오지 못했습니다." });
  }
}

async function handleSaveData(request: HttpRequest, context: InvocationContext) {
  try {
    const account = await getAuthenticatedAccount(request);
    if (!account) {
      return jsonResponse(401, { error: "로그인이 필요합니다." });
    }

    const body = await readJson(request);
    if (!isRecord(body) || !isRecord(body.data)) {
      return jsonResponse(400, { error: "가계부 데이터 형식이 올바르지 않습니다." });
    }

    const data = body.data;
    const members = data.members;
    const ledgers = data.ledgers;
    const expenses = data.expenses;
    const revision = body.revision;
    if (
      typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      !Array.isArray(members) ||
      !Array.isArray(ledgers) ||
      !Array.isArray(expenses) ||
      typeof data.activeLedgerId !== "string" ||
      typeof data.activeMemberId !== "string"
    ) {
      return jsonResponse(400, { error: "가계부 데이터 형식이 올바르지 않습니다." });
    }

    if (members.length > 100 || ledgers.length > 100 || expenses.length > 10000) {
      return jsonResponse(413, { error: "저장할 수 있는 데이터 양을 초과했습니다." });
    }

    const activeMember = members.find(
      (member) => isRecord(member) && member.id === data.activeMemberId,
    );
    if (!isRecord(activeMember) || typeof activeMember.name !== "string" || activeMember.name.trim().length < 1 || activeMember.name.trim().length > 40) {
      return jsonResponse(400, { error: "프로필 이름을 확인해 주세요." });
    }

    const payload = JSON.stringify({ ...data, session: true });
    if (Buffer.byteLength(payload, "utf8") > MAX_DATA_BYTES) {
      return jsonResponse(413, { error: "영수증 이미지가 포함된 데이터가 너무 큽니다." });
    }

    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<{ revision: string }>(
        `UPDATE account_data
         SET payload = $1::jsonb, revision = revision + 1, updated_at = NOW()
         WHERE account_id = $2 AND revision = $3
         RETURNING revision`,
        [payload, account.id, revision],
      );
      if (!result.rows[0]) {
        await client.query("ROLLBACK");
        return jsonResponse(409, { error: "다른 기기에서 데이터가 먼저 변경되었습니다. 최신 내용을 다시 불러와 주세요." });
      }

      await client.query("UPDATE accounts SET display_name = $1 WHERE id = $2", [activeMember.name.trim(), account.id]);
      await client.query("COMMIT");
      return jsonResponse(200, { revision: Number(result.rows[0].revision) });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    context.error("Account data save failed.", error);
    return jsonResponse(500, { error: "가계부 데이터를 저장하지 못했습니다." });
  }
}

app.http("getData", { route: "data", methods: ["GET"], authLevel: "anonymous", handler: handleGetData });
app.http("saveData", { route: "data", methods: ["PUT"], authLevel: "anonymous", handler: handleSaveData });
