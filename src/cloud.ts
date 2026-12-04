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
