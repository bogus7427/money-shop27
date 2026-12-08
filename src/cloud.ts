import { createClient } from "@supabase/supabase-js";
import { DEFAULT_SETTINGS, type Category, type CurrencyMode, type Expense, type TripSettings } from "./types";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const RECEIPT_BUCKET = "receipts";

export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const supabase = supabaseConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

function db() {
  if (!supabase) throw new Error("Supabase 환경변수(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)가 설정되지 않았습니다.");
  return supabase;
}

/* ---------- 설정 (환율·예산·작성자) : trip_settings 단일 행(id=1) ---------- */

interface SettingsRow {
  trip_name: string;
  currency_code: string;
  exchange_rate: number;
  budget_krw: number;
  authors: string[] | null;
}

export async function loadSettings(): Promise<TripSettings> {
  const { data, error } = await db().from("trip_settings").select("*").eq("id", 1).maybeSingle<SettingsRow>();
  if (error) throw new Error(`설정을 불러오지 못했습니다: ${error.message}`);
  if (!data) return DEFAULT_SETTINGS;
  return {
    tripName: data.trip_name,
    currencyCode: data.currency_code,
    exchangeRate: Number(data.exchange_rate),
    budgetKrw: Number(data.budget_krw),
    authors: data.authors?.length ? data.authors : DEFAULT_SETTINGS.authors,
  };
}

export async function saveSettings(settings: TripSettings): Promise<void> {
  const { error } = await db().from("trip_settings").upsert({
    id: 1,
    trip_name: settings.tripName,
    currency_code: settings.currencyCode,
    exchange_rate: settings.exchangeRate,
    budget_krw: settings.budgetKrw,
    authors: settings.authors,
    updated_at: new Date().toISOString(),
  });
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

export async function listExpenses(): Promise<Expense[]> {
  const { data, error } = await db()
    .from("expenses")
    .select("*")
    .order("spent_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(`지출 내역을 불러오지 못했습니다: ${error.message}`);
  return (data as ExpenseRow[]).map(fromRow);
}

export async function createExpense(input: ExpenseInput): Promise<Expense> {
  const { data, error } = await db().from("expenses").insert(toRow(input)).select().single<ExpenseRow>();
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

export async function uploadReceipt(blob: Blob): Promise<{ url: string; path: string }> {
  const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.jpg`;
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
  const response = await fetch("/api/scan-receipt", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-app-passcode": import.meta.env.VITE_APP_PASSCODE ?? "" },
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

  return { merchant, date, total, currency, category: "기타", memo: "" };
}

/** 작성자 이름 변경 시 기존 지출 내역의 작성자도 함께 바꿉니다. */
export async function renameAuthor(from: string, to: string): Promise<void> {
  const { error } = await db().from("expenses").update({ author: to }).eq("author", from);
  if (error) throw new Error(`기존 내역의 작성자 이름을 바꾸지 못했습니다: ${error.message}`);
}
