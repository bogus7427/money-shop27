import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import type { HttpRequest } from "@azure/functions";
import { getPool } from "./db.js";

const SESSION_COOKIE = "moa_session";
const SESSION_DAYS = 30;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

export interface AuthenticatedAccount {
  id: string;
  username: string;
  displayName: string;
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parts = encoded.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== String(SCRYPT_N) || parts[2] !== String(SCRYPT_R) || parts[3] !== String(SCRYPT_P)) {
    return false;
  }

  const salt = Buffer.from(parts[4], "base64url");
  const expected = Buffer.from(parts[5], "base64url");
  if (salt.length !== 16 || expected.length !== KEY_LENGTH) {
    return false;
  }

  const actual = await deriveKey(password, salt);
  return timingSafeEqual(actual, expected);
}

export function normalizeUsername(value: string): string | undefined {
  const username = value.normalize("NFKC").trim().toLocaleLowerCase("en-US");
  return /^[\p{L}\p{N}._-]{3,32}$/u.test(username) ? username : undefined;
}

export function sessionCookie(token: string, clear = false): string {
  const secure = process.env.NODE_ENV === "production" || Boolean(process.env.WEBSITE_INSTANCE_ID);
  const maxAge = clear ? 0 : SESSION_DAYS * 24 * 60 * 60;
  const value = clear ? "" : token;
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function readSessionToken(request: HttpRequest): string | undefined {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return undefined;
  }

  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  return cookie?.slice(SESSION_COOKIE.length + 1) || undefined;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(accountId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const pool = getPool();
  await pool.query("DELETE FROM account_sessions WHERE expires_at <= NOW()");
  await pool.query(
    "INSERT INTO account_sessions (token_hash, account_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '30 days')",
    [tokenHash, accountId],
  );
  return token;
}

export async function getAuthenticatedAccount(request: HttpRequest): Promise<AuthenticatedAccount | undefined> {
  const token = readSessionToken(request);
  if (!token) {
    return undefined;
  }

  const pool = getPool();
  const result = await pool.query<{
    id: string;
    username: string;
    display_name: string;
  }>(
    `SELECT accounts.id, accounts.username, accounts.display_name
     FROM account_sessions
     JOIN accounts ON accounts.id = account_sessions.account_id
     WHERE account_sessions.token_hash = $1 AND account_sessions.expires_at > NOW()`,
    [hashSessionToken(token)],
  );

  const account = result.rows[0];
  return account
    ? { id: account.id, username: account.username, displayName: account.display_name }
    : undefined;
}

export async function revokeSession(request: HttpRequest): Promise<void> {
  const token = readSessionToken(request);
  if (!token) {
    return;
  }

  await getPool().query("DELETE FROM account_sessions WHERE token_hash = $1", [hashSessionToken(token)]);
}
