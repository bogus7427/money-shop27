import { createClient, type Session } from "@supabase/supabase-js";
import { type Category, type CurrencyMode, type Expense, type LedgerMember, type LedgerRole, type LedgerSummary, type TripSettings } from "./types";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const RECEIPT_BUCKET = "receipts";

export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const supabase = supabaseConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

function db() {
  if (!supabase) throw new Error("Supabase 환경변수(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)가 설정되지 않았습니다.");
  return supabase;
}

/* ---------- 회원가입 · 로그인 (Supabase Auth, 이메일 + 비밀번호) ---------- */

const AUTH_ERRORS: [RegExp, string][] = [
  [/invalid login credentials/i, "이메일 또는 비밀번호가 맞지 않아요."],
  [/email not confirmed/i, "이메일 인증을 먼저 완료해 주세요. 메일함(스팸함 포함)을 확인해 주세요."],
  [/already registered|already been registered/i, "이미 가입된 이메일이에요. 로그인해 주세요."],
  [/password should be at least/i, "비밀번호는 6자 이상이어야 해요."],
  [/unable to validate email|invalid email|email address .* is invalid/i, "이메일 주소를 확인해 주세요."],
  [/rate limit|too many/i, "요청이 너무 많아요. 잠시 후 다시 시도해 주세요."],
];
const authMessage = (message: string) => AUTH_ERRORS.find(([pattern]) => pattern.test(message))?.[1] ?? message;

export async function getSession(): Promise<Session | null> {
  const { data } = await db().auth.getSession();
  return data.session;
}

/** 로그인 상태가 바뀔 때마다 호출됩니다. 반환값을 호출하면 구독이 해제됩니다. */
export function onAuthChange(callback: (session: Session | null) => void): () => void {
  const { data } = db().auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}

/** 가입 후 이메일 인증이 필요하면 needsConfirmation이 true입니다. */
export async function signUp(email: string, password: string, name: string): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await db().auth.signUp({
    email,
    password,
    options: { data: { name }, emailRedirectTo: window.location.origin },
  });
  if (error) throw new Error(authMessage(error.message));
  // 이미 가입된 이메일이면 Supabase는 오류 대신 identities가 빈 사용자를 돌려줍니다.
  if (data.user && !data.user.identities?.length) throw new Error("이미 가입된 이메일이에요. 로그인해 주세요.");
  return { needsConfirmation: !data.session };
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await db().auth.signInWithPassword({ email, password });
  if (error) throw new Error(authMessage(error.message));
}

export async function signOut(): Promise<void> {
  await db().auth.signOut();
}

export interface Profile {
  email: string;
  name: string;
  phone: string;
  address: string;
}

export async function getProfile(): Promise<Profile> {
  const { data, error } = await db().auth.getUser();
  if (error || !data.user) throw new Error("내 정보를 불러오지 못했어요. 다시 로그인해 주세요.");
  const meta = data.user.user_metadata ?? {};
  return { email: data.user.email ?? "", name: String(meta.name ?? ""), phone: String(meta.phone ?? ""), address: String(meta.address ?? "") };
}

/** 이름·전화번호·주소를 저장하고, 내가 속한 장부들의 멤버 이름도 함께 바꿉니다. */
export async function updateProfile(profile: Omit<Profile, "email">): Promise<void> {
  const { data, error } = await db().auth.updateUser({ data: { name: profile.name, phone: profile.phone, address: profile.address } });
  if (error) throw new Error(`내 정보를 저장하지 못했어요: ${authMessage(error.message)}`);
  if (data.user) await db().from("ledger_members").update({ display_name: profile.name.slice(0, 30) }).eq("user_id", data.user.id);
}

/** 현재 비밀번호를 확인한 뒤 새 비밀번호로 바꿉니다. */
export async function changePassword(email: string, current: string, next: string): Promise<void> {
  const check = await db().auth.signInWithPassword({ email, password: current });
  if (check.error) throw new Error("현재 비밀번호가 맞지 않아요.");
  const { error } = await db().auth.updateUser({ password: next });
  if (error) throw new Error(/different from the old/i.test(error.message) ? "지금과 다른 비밀번호를 입력해 주세요." : authMessage(error.message));
}

export const displayNameOf = (session: Session) =>
  String(session.user.user_metadata?.name ?? "").trim() || session.user.email?.split("@")[0] || "나";

/* ---------- 장부 목록 · 만들기 · 참여 ---------- */

interface LedgerRow {
  id: string;
  name: string;
  currency_code: string;
  exchange_rate: number;
  budget_krw: number;
  authors: string[] | null;
  invite_code: string;
  created_at: string;
  ledger_members: { role: LedgerRole; user_id: string }[];
}

export async function listLedgers(userId: string): Promise<LedgerSummary[]> {
  const { data, error } = await db()
    .from("ledgers")
    .select("id, name, invite_code, created_at, ledger_members!inner(role, user_id)")
    .eq("ledger_members.user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`장부 목록을 불러오지 못했습니다: ${error.message}`);
  return (data as unknown as LedgerRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    role: row.ledger_members[0]?.role ?? "member",
  }));
}

export async function createLedger(settings: TripSettings): Promise<string> {
  const { data, error } = await db().rpc("create_ledger", {
    p_name: settings.tripName,
    p_currency_code: settings.currencyCode,
    p_exchange_rate: settings.exchangeRate,
    p_budget_krw: settings.budgetKrw,
    p_authors: settings.authors,
  });
  if (error) throw new Error(`장부를 만들지 못했습니다: ${error.message}`);
  return data as string;
}

export async function joinLedger(code: string): Promise<string> {
  const { data, error } = await db().rpc("join_ledger", { p_code: code.trim().toUpperCase() });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function listMembers(ledgerId: string): Promise<LedgerMember[]> {
  const { data, error } = await db()
    .from("ledger_members")
    .select("user_id, role, display_name, joined_at")
    .eq("ledger_id", ledgerId)
    .order("joined_at", { ascending: true });
  if (error) throw new Error(`멤버 목록을 불러오지 못했습니다: ${error.message}`);
  return (data as { user_id: string; role: LedgerRole; display_name: string }[])
    .map((row) => ({ userId: row.user_id, role: row.role, name: row.display_name || "이름 없음" }));
}

export async function setMemberRole(ledgerId: string, userId: string, role: LedgerRole): Promise<void> {
  const { error } = await db().rpc("set_member_role", { p_ledger: ledgerId, p_user: userId, p_role: role });
  if (error) throw new Error(error.message);
}

export async function removeMember(ledgerId: string, userId: string): Promise<void> {
  const { error } = await db().rpc("remove_member", { p_ledger: ledgerId, p_user: userId });
  if (error) throw new Error(error.message);
}

export async function leaveLedger(ledgerId: string, userId: string): Promise<void> {
  const { error } = await db().from("ledger_members").delete().eq("ledger_id", ledgerId).eq("user_id", userId);
  if (error) throw new Error(`장부에서 나가지 못했습니다: ${error.message}`);
}

/** 장부와 그 안의 지출·영수증 사진을 모두 지웁니다. 주인만 할 수 있습니다. */
export async function deleteLedger(ledgerId: string): Promise<void> {
  // 사진은 멤버일 때만 지울 수 있으므로 장부보다 먼저 지웁니다. 사진 삭제 실패는 장부 삭제를 막지 않습니다.
  const { data: rows } = await db().from("expenses").select("receipt_path").eq("ledger_id", ledgerId).not("receipt_path", "is", null);
  const paths = (rows ?? []).map((row) => row.receipt_path as string);
  for (let i = 0; i < paths.length; i += 100) await db().storage.from(RECEIPT_BUCKET).remove(paths.slice(i, i + 100));
  const { data, error } = await db().from("ledgers").delete().eq("id", ledgerId).select("id");
  if (error) throw new Error(`장부를 삭제하지 못했습니다: ${error.message}`);
  if (!data?.length) throw new Error("장부를 만든 사람만 삭제할 수 있어요.");
}

/* ---------- 장부 설정 (이름·환율·예산·작성자) ---------- */

export async function loadSettings(ledgerId: string): Promise<TripSettings> {
  const { data, error } = await db()
    .from("ledgers")
    .select("name, currency_code, exchange_rate, budget_krw, authors")
    .eq("id", ledgerId)
    .maybeSingle<Omit<LedgerRow, "id" | "invite_code" | "created_at" | "ledger_members">>();
  if (error) throw new Error(`설정을 불러오지 못했습니다: ${error.message}`);
  if (!data) throw new Error("장부를 찾을 수 없어요. 장부에서 나갔거나 삭제되었을 수 있어요.");
  return {
    tripName: data.name,
    currencyCode: data.currency_code,
    exchangeRate: Number(data.exchange_rate),
    budgetKrw: Number(data.budget_krw),
    authors: data.authors ?? [],
  };
}

export async function saveSettings(ledgerId: string, settings: TripSettings): Promise<void> {
  const { error } = await db().from("ledgers").update({
    name: settings.tripName,
    currency_code: settings.currencyCode,
    exchange_rate: settings.exchangeRate,
    budget_krw: settings.budgetKrw,
    authors: settings.authors,
    updated_at: new Date().toISOString(),
  }).eq("id", ledgerId);
  if (error) throw new Error(`설정을 저장하지 못했습니다: ${error.message}`);
}

/* ---------- 지출 ---------- */

interface ExpenseRow {
  id: string;
  spent_on: string;
  merchant: string;
  category: string;
  currency: CurrencyMode;
  local_amount: number | null;
  exchange_rate: number | null;
  krw_amount: number;
  memo: string | null;
  author: string;
  receipt_url: string | null;
  receipt_path: string | null;
  created_at: string;
}

const fromRow = (row: ExpenseRow): Expense => ({
  id: row.id,
  date: row.spent_on,
  merchant: row.merchant,
  category: row.category as Category,
  currency: row.currency,
  localAmount: row.local_amount === null ? null : Number(row.local_amount),
  exchangeRate: row.exchange_rate === null ? null : Number(row.exchange_rate),
  krwAmount: Number(row.krw_amount),
  memo: row.memo ?? "",
  author: row.author,
  receiptUrl: row.receipt_url,
  receiptPath: row.receipt_path,
  createdAt: row.created_at,
});

export type ExpenseInput = Omit<Expense, "id" | "createdAt">;

const toRow = (input: ExpenseInput) => ({
  spent_on: input.date,
  merchant: input.merchant,
  category: input.category,
  currency: input.currency,
  local_amount: input.localAmount,
  exchange_rate: input.exchangeRate,
  krw_amount: input.krwAmount,
  memo: input.memo,
  author: input.author,
  receipt_url: input.receiptUrl,
  receipt_path: input.receiptPath,
});

export async function listExpenses(ledgerId: string): Promise<Expense[]> {
  const { data, error } = await db()
    .from("expenses")
    .select("*")
    .eq("ledger_id", ledgerId)
    .order("spent_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(`지출 내역을 불러오지 못했습니다: ${error.message}`);
  return (data as ExpenseRow[]).map(fromRow);
}

export async function createExpense(ledgerId: string, input: ExpenseInput): Promise<Expense> {
  const { data, error } = await db().from("expenses").insert({ ...toRow(input), ledger_id: ledgerId }).select().single<ExpenseRow>();
  if (error) throw new Error(`지출을 저장하지 못했습니다: ${error.message}`);
  return fromRow(data);
}

export async function updateExpense(id: string, input: ExpenseInput): Promise<Expense> {
  const { data, error } = await db().from("expenses").update(toRow(input)).eq("id", id).select().single<ExpenseRow>();
  if (error) throw new Error(`지출을 수정하지 못했습니다: ${error.message}`);
  return fromRow(data);
}

export async function deleteExpense(expense: Expense): Promise<void> {
  const { error } = await db().from("expenses").delete().eq("id", expense.id);
  if (error) throw new Error(`지출을 삭제하지 못했습니다: ${error.message}`);
  if (expense.receiptPath) {
    // 이미지 삭제 실패는 장부 삭제를 막지 않습니다.
    await db().storage.from(RECEIPT_BUCKET).remove([expense.receiptPath]);
  }
}

/* ---------- 영수증 이미지: 압축 후 Storage 업로드 ---------- */

/** 가로 maxWidth(px) 이하로 줄이고 JPEG(quality)로 재인코딩합니다. */
export function compressImage(file: File, maxWidth = 1000, quality = 0.75): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("이미지 파일을 읽지 못했습니다."));
    };
    image.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxWidth / image.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("이미지를 처리할 수 없는 브라우저입니다."));
        return;
      }
      context.fillStyle = "#fff"; // 투명 PNG가 검게 변하지 않도록
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("이미지 압축에 실패했습니다."))), "image/jpeg", quality);
    };
    image.src = url;
  });
}

/** 경로 첫 폴더가 장부 id여야 Storage 정책상 업로드가 허용됩니다. */
export async function uploadReceipt(ledgerId: string, blob: Blob): Promise<{ url: string; path: string }> {
  const path = `${ledgerId}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.jpg`;
  const storage = db().storage.from(RECEIPT_BUCKET);
  const { error } = await storage.upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw new Error(`영수증 업로드 실패: ${error.message}`);
  return { url: storage.getPublicUrl(path).data.publicUrl, path };
}

export async function removeReceipt(path: string): Promise<void> {
  await db().storage.from(RECEIPT_BUCKET).remove([path]);
}

/* ---------- 실시간 환율 조회 (무료, API 키 불필요 · 하루 1회 갱신) ---------- */

export interface FetchedRate {
  rate: number;
  updatedAt: string;
}

/** 1 {code} = ?원 을 조회합니다. */
export async function fetchKrwRate(code: string): Promise<FetchedRate> {
  const currency = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("통화 코드는 영문 3자리예요. 예: THB, PHP, VND");
  if (currency === "KRW") return { rate: 1, updatedAt: new Date().toISOString() };
  let response: Response;
  try {
    response = await fetch(`https://open.er-api.com/v6/latest/${currency}`);
  } catch {
    throw new Error("환율 서버에 연결하지 못했어요. 환율을 직접 입력해 주세요.");
  }
  const body = await response.json().catch(() => null) as { result?: string; rates?: Record<string, number>; time_last_update_unix?: number } | null;
  const rate = body?.rates?.KRW;
  if (!response.ok || body?.result !== "success" || !rate) throw new Error(`'${currency}' 환율을 찾지 못했어요. 통화 코드를 확인해 주세요.`);
  return {
    rate: rate >= 100 ? Math.round(rate * 100) / 100 : Math.round(rate * 10000) / 10000,
    updatedAt: new Date((body.time_last_update_unix ?? Date.now() / 1000) * 1000).toISOString(),
  };
}

/* ---------- 영수증 AI 인식 (Vercel /api/scan-receipt → Gemini) ---------- */

export interface ScannedReceipt {
  merchant: string;
  date: string;
  total: number;
  currency: string;
  category: string;
  memo: string;
}

const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error("이미지를 읽지 못했습니다."));
  reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
  reader.readAsDataURL(blob);
});

/** 브라우저 안의 tesseract.js OCR로 먼저 읽고, 실패하거나 총액을 못 찾으면 Gemini로 다시 읽습니다. */
export async function scanReceipt(blob: Blob, currencyHint: string): Promise<ScannedReceipt> {
  try {
    const result = await scanWithTesseract(blob, currencyHint);
    if (result.total > 0) return result;
    console.warn("OCR에서 총액을 찾지 못해 Gemini로 전환");
  } catch (ocrError) {
    console.warn("OCR 실패, Gemini로 전환:", ocrError);
  }
  return scanWithGemini(blob, currencyHint);
}

async function scanWithGemini(blob: Blob, currencyHint: string): Promise<ScannedReceipt> {
  const token = (await db().auth.getSession()).data.session?.access_token ?? "";
  const response = await fetch("/api/scan-receipt", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ image: await blobToBase64(blob), currencyHint }),
  });
  const body = await response.json().catch(() => null) as (ScannedReceipt & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? "영수증을 인식하지 못했어요. 직접 입력해 주세요.");
  return body;
}

async function scanWithTesseract(blob: Blob, currencyHint: string): Promise<ScannedReceipt> {
  const { createWorker } = await import("tesseract.js"); // 필요할 때만 불러옵니다
  const worker = await createWorker(["kor", "eng"]);
  try {
    const { data } = await worker.recognize(blob);
    return parseReceiptText(data.text, currencyHint);
  } finally {
    await worker.terminate();
  }
}

const CURRENCY_MARKS: [RegExp, string][] = [
  [/₩|원\b|\bKRW\b/i, "KRW"], [/฿|\bTHB\b|baht/i, "THB"], [/₱|\bPHP\b/i, "PHP"],
  [/₫|\bVND\b|đ\b/i, "VND"], [/\bUSD\b|US\$/i, "USD"], [/¥|\bJPY\b|円/i, "JPY"], [/€|\bEUR\b/i, "EUR"],
];

/** OCR 글자에서 가게·날짜·총액·통화를 규칙으로 찾아냅니다. */
export function parseReceiptText(text: string, currencyHint: string): ScannedReceipt {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const toNumber = (raw: string) => {
    let s = raw.replace(/\s/g, "");
    // 1.234,56 형식 → 1234.56, 1,234 → 1234
    if (/,\d{2}$/.test(s) && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,(?=\d{3}(\D|$))/g, "").replace(/\.(?=\d{3}(\D|$))/g, "");
    const n = Number(s.replace(/[^\d.]/g, ""));
    return Number.isFinite(n) ? n : 0;
  };
  const numbersIn = (line: string) => (line.match(/\d[\d.,\s]*\d|\d/g) ?? []).map(toNumber).filter((n) => n > 0);

  const totalKeyword = /grand\s*total|total|amount\s*due|합\s*계|총\s*액|결제\s*금액|받을\s*금액|청구|tổng|รวม|ยอด/i;
  const excludeKeyword = /sub\s*total|소\s*계|부가세|vat|tax|change|거스름|할인|cash/i;
  let total = 0;
  for (const line of lines) {
    if (totalKeyword.test(line) && !excludeKeyword.test(line)) {
      const nums = numbersIn(line);
      if (nums.length) total = nums[nums.length - 1]; // 마지막 합계 줄이 보통 최종 금액
    }
  }
  if (!total) total = Math.max(0, ...lines.flatMap(numbersIn).filter((n) => n < 100_000_000));

  let date = "";
  const ymd = text.match(/(20\d{2})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  const dmy = text.match(/\b(\d{1,2})[.\-/](\d{1,2})[.\-/](20\d{2})\b/);
  if (ymd) date = `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  else if (dmy) date = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  if (date && Number.isNaN(Date.parse(date))) date = "";

  const merchant = lines.find((line) => /\p{L}{2,}/u.test(line) && !/\d{4}/.test(line))?.slice(0, 100) ?? "";
  const currency = CURRENCY_MARKS.find(([pattern]) => pattern.test(text))?.[1] ?? currencyHint;

  return { merchant, date, total, currency, category: guessCategory(text), memo: "" };
}

/** 영수증 글자에 들어 있는 단어로 분류를 추정합니다. 먼저 맞는 항목이 이깁니다. */
const CATEGORY_KEYWORDS: [string, RegExp][] = [
  ["숙박", /hotel|hostel|resort|inn\b|guest\s*house|lodge|room\s*charge|check[-\s]?in|호텔|숙박|게스트하우스|리조트|โรงแรม|khách sạn/i],
  ["교통", /taxi|grab|bolt|uber|bus\b|train|metro|mrt|bts|airline|airport|flight|ticket\s*no|fuel|petrol|gasoline|parking|toll|jeepney|ferry|택시|버스|지하철|기차|항공|주유|주차|톨게이트|xe|แท็กซี่/i],
  ["입장·체험", /admission|entrance|museum|tour\b|park\s*ticket|zoo|aquarium|temple|palace|cinema|movie|show|입장|관람|투어|체험|박물관|동물원|ค่าเข้า|vé tham quan/i],
  ["사역·선교", /church|ministry|mission|donation|offering|stationery|print|교회|선교|헌금|후원|문구|인쇄|사역/i],
  ["간식", /cafe|coffee|starbucks|latte|americano|tea\b|bubble|boba|bakery|bread|donut|ice\s*cream|dessert|snack|7-?eleven|family\s*mart|convenience|카페|커피|아메리카노|라떼|빵|베이커리|아이스크림|디저트|간식|편의점|ร้านกาแฟ|cà phê/i],
  ["식비", /restaurant|dining|kitchen|grill|bbq|buffet|noodle|rice|chicken|pizza|burger|meal|food|table\s*\d|dine[-\s]?in|식당|음식|식사|밥|국수|치킨|피자|버거|ร้านอาหาร|nhà hàng|cơm|phở/i],
];

function guessCategory(text: string): string {
  return CATEGORY_KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? "기타";
}

/** 작성자 이름 변경 시 기존 지출 내역의 작성자도 함께 바꿉니다. */
export async function renameAuthor(ledgerId: string, from: string, to: string): Promise<void> {
  const { error } = await db().from("expenses").update({ author: to }).eq("ledger_id", ledgerId).eq("author", from);
  if (error) throw new Error(`기존 내역의 작성자 이름을 바꾸지 못했습니다: ${error.message}`);
}
