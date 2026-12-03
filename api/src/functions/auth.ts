import { randomUUID } from "node:crypto";
import { app, type HttpRequest, type InvocationContext } from "@azure/functions";
import { createAccountData } from "../lib/app-data.js";
import {
  createSession,
  getAuthenticatedAccount,
  hashPassword,
  normalizeUsername,
  revokeSession,
  sessionCookie,
  verifyPassword,
} from "../lib/auth.js";
import { getPool } from "../lib/db.js";
import { InvalidJsonError, isRecord, jsonResponse, readJson } from "../lib/http.js";

const MAX_FAILED_LOGINS = 5;

async function handleRegister(request: HttpRequest, context: InvocationContext) {
  try {
    const body = await readJson(request);
    if (!isRecord(body) || typeof body.username !== "string" || typeof body.displayName !== "string" || typeof body.password !== "string") {
      return jsonResponse(400, { error: "사용자명, 표시 이름, 비밀번호를 입력해 주세요." });
    }

    const username = normalizeUsername(body.username);
    const displayName = body.displayName.trim();
    const password = body.password;
    if (!username) {
      return jsonResponse(400, { error: "사용자명은 한글/영문/숫자와 . _ -만 사용해 3~32자로 입력해 주세요." });
    }
    if (displayName.length < 1 || displayName.length > 40) {
      return jsonResponse(400, { error: "표시 이름은 1~40자로 입력해 주세요." });
    }
    if (password.length < 10 || password.length > 128) {
      return jsonResponse(400, { error: "비밀번호는 10~128자로 입력해 주세요." });
    }

    const passwordHash = await hashPassword(password);
    const pool = getPool();
    const client = await pool.connect();
    let account: { id: string };
    try {
      await client.query("BEGIN");
      const created = await client.query<{ id: string }>(
        "INSERT INTO accounts (id, username, display_name, password_hash) VALUES ($1, $2, $3, $4) RETURNING id",
        [randomUUID(), username, displayName, passwordHash],
      );
      account = created.rows[0];
      await client.query(
        "INSERT INTO account_data (account_id, payload) VALUES ($1, $2::jsonb)",
        [account.id, JSON.stringify(createAccountData(displayName))],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      if (isRecord(error) && error.code === "23505") {
        return jsonResponse(409, { error: "이미 사용 중인 사용자명입니다." });
      }
      throw error;
    } finally {
      client.release();
    }

    const token = await createSession(account.id);
    const savedData = await pool.query<{ payload: unknown; revision: string }>(
      "SELECT payload, revision FROM account_data WHERE account_id = $1",
      [account.id],
    );
    return jsonResponse(201, {
      account: { username, displayName },
      data: savedData.rows[0].payload,
      revision: Number(savedData.rows[0].revision),
    }, { "Set-Cookie": sessionCookie(token) });
  } catch (error) {
    if (error instanceof InvalidJsonError) {
      return jsonResponse(400, { error: error.message });
    }
    context.error("Account registration failed.", error);
    return jsonResponse(500, { error: "계정을 만들지 못했습니다. 잠시 후 다시 시도해 주세요." });
  }
}

async function handleLogin(request: HttpRequest, context: InvocationContext) {
  try {
    const body = await readJson(request);
    if (!isRecord(body) || typeof body.username !== "string" || typeof body.password !== "string") {
      return jsonResponse(400, { error: "사용자명과 비밀번호를 입력해 주세요." });
    }

    const username = normalizeUsername(body.username);
    if (!username || body.password.length > 128) {
      return jsonResponse(401, { error: "사용자명 또는 비밀번호가 올바르지 않습니다." });
    }

    const pool = getPool();
    const attempts = await pool.query<{ failures: number; locked_until: Date | null }>(
      "SELECT failures, locked_until FROM login_attempts WHERE username = $1",
      [username],
    );
    const attempt = attempts.rows[0];
    if (attempt?.locked_until && attempt.locked_until > new Date()) {
      return jsonResponse(429, { error: "로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요." });
    }

    const result = await pool.query<{ id: string; display_name: string; password_hash: string }>(
      "SELECT id, display_name, password_hash FROM accounts WHERE username = $1",
      [username],
    );
    const account = result.rows[0];
    const validPassword = account
      ? await verifyPassword(body.password, account.password_hash)
      : await hashPassword(body.password).then(() => false);

    if (!account || !validPassword) {
      await pool.query(
        `INSERT INTO login_attempts (username, failures, window_started_at, locked_until)
         VALUES ($1, 1, NOW(), NULL)
         ON CONFLICT (username) DO UPDATE SET
           failures = CASE
             WHEN login_attempts.window_started_at < NOW() - INTERVAL '15 minutes' THEN 1
             ELSE login_attempts.failures + 1
           END,
           window_started_at = CASE
             WHEN login_attempts.window_started_at < NOW() - INTERVAL '15 minutes' THEN NOW()
             ELSE login_attempts.window_started_at
           END,
           locked_until = CASE
             WHEN login_attempts.window_started_at < NOW() - INTERVAL '15 minutes' THEN NULL
             WHEN login_attempts.failures + 1 >= $2 THEN NOW() + INTERVAL '15 minutes'
             ELSE NULL
           END`,
        [username, MAX_FAILED_LOGINS],
      );
      return jsonResponse(401, { error: "사용자명 또는 비밀번호가 올바르지 않습니다." });
    }

    await pool.query("DELETE FROM login_attempts WHERE username = $1", [username]);
    const token = await createSession(account.id);
    const data = await pool.query<{ payload: unknown; revision: string }>(
      "SELECT payload, revision FROM account_data WHERE account_id = $1",
      [account.id],
    );
    if (!data.rows[0]) {
      throw new Error("Account data was not initialized.");
    }

    return jsonResponse(200, {
      account: { username, displayName: account.display_name },
      data: data.rows[0].payload,
      revision: Number(data.rows[0].revision),
    }, { "Set-Cookie": sessionCookie(token) });
  } catch (error) {
    if (error instanceof InvalidJsonError) {
      return jsonResponse(400, { error: error.message });
    }
    context.error("Account sign-in failed.", error);
    return jsonResponse(500, { error: "로그인할 수 없습니다. 서버 설정을 확인해 주세요." });
  }
}

async function handleCurrentSession(request: HttpRequest, context: InvocationContext) {
  try {
    const account = await getAuthenticatedAccount(request);
    if (!account) {
      return jsonResponse(401, { error: "로그인이 필요합니다." });
    }

    const data = await getPool().query<{ payload: unknown; revision: string }>(
      "SELECT payload, revision FROM account_data WHERE account_id = $1",
      [account.id],
    );
    if (!data.rows[0]) {
      throw new Error("Account data was not initialized.");
    }

    return jsonResponse(200, {
      account: { username: account.username, displayName: account.displayName },
      data: data.rows[0].payload,
      revision: Number(data.rows[0].revision),
    });
  } catch (error) {
    context.error("Session lookup failed.", error);
    return jsonResponse(500, { error: "로그인 상태를 확인하지 못했습니다." });
  }
}

async function handleLogout(request: HttpRequest, context: InvocationContext) {
  try {
    await revokeSession(request);
    return jsonResponse(200, { ok: true }, { "Set-Cookie": sessionCookie("", true) });
  } catch (error) {
    context.error("Sign-out failed.", error);
    return jsonResponse(500, { error: "로그아웃하지 못했습니다." });
  }
}

app.http("register", { route: "auth/register", methods: ["POST"], authLevel: "anonymous", handler: handleRegister });
app.http("login", { route: "auth/login", methods: ["POST"], authLevel: "anonymous", handler: handleLogin });
app.http("currentSession", { route: "auth/me", methods: ["GET"], authLevel: "anonymous", handler: handleCurrentSession });
app.http("logout", { route: "auth/logout", methods: ["POST"], authLevel: "anonymous", handler: handleLogout });
