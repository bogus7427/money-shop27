export type Category =
  | "식비"
  | "간식"
  | "교통"
  | "숙박"
  | "입장·체험"
  | "사역·선교"
  | "기타";

/** LOCAL = 현지 화폐, KRW = 원화 */
export type CurrencyMode = "LOCAL" | "KRW";

export interface Expense {
  id: string;
  date: string;
  merchant: string;
  category: Category;
  currency: CurrencyMode;
  /** 현지 금액 (원화로 입력한 경우 null) */
  localAmount: number | null;
  /** 저장 당시 적용 환율 (1 현지화폐 = N원) */
  exchangeRate: number | null;
  /** 원화 환산 금액 — 합계/잔액은 모두 이 값 기준 */
  krwAmount: number;
  memo: string;
  author: string;
  receiptUrl: string | null;
  receiptPath: string | null;
  createdAt: string;
}

export interface TripSettings {
  tripName: string;
  currencyCode: string;
  /** 1 현지화폐 = exchangeRate 원 */
  exchangeRate: number;
  budgetKrw: number;
  authors: string[];
}

export const DEFAULT_SETTINGS: TripSettings = {
  tripName: "중고등부 해외 비전트립",
  currencyCode: "USD",
  exchangeRate: 1400,
  budgetKrw: 5000000,
  authors: ["교사1", "교사2", "교사3", "교사4", "교사5"],
};

export const CATEGORIES: Category[] = ["식비", "간식", "교통", "숙박", "입장·체험", "사역·선교", "기타"];

export const CATEGORY_COLORS: Record<Category, string> = {
  식비: "#6274e8",
  간식: "#a486e8",
  교통: "#51b9a2",
  숙박: "#e5aa54",
  "입장·체험": "#e47e88",
  "사역·선교": "#58a4d5",
  기타: "#9ba3b5",
};

export const toKrw = (localAmount: number, rate: number) => Math.round(localAmount * rate);
