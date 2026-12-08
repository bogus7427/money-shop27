import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, Category, CATEGORY_COLORS, CurrencyMode, DEFAULT_SETTINGS, Expense, toKrw, TripSettings } from "./types";
import { exportExcel } from "./excel";
import {
  compressImage,
  createExpense,
  deleteExpense,
  ExpenseInput,
  fetchKrwRate,
  listExpenses,
  loadSettings,
  removeReceipt,
  renameAuthor,
  saveSettings,
  scanReceipt,
  supabaseConfigured,
  updateExpense,
  uploadReceipt,
} from "./cloud";

type Page = "home" | "expenses" | "receipt" | "budget";
type IconName =
  | "home" | "list" | "receipt" | "chart" | "users" | "settings" | "plus"
  | "search" | "chevron" | "camera" | "upload" | "arrow" | "calendar"
  | "more" | "close" | "check" | "sparkles" | "wallet" | "trash"
  | "edit" | "download" | "lock" | "logout" | "image" | "shield" | "menu" | "refresh";

const AUTH_KEY = "trip-ledger-auth-v1";
const AUTHOR_KEY = "trip-ledger-author-v1";
const PASSCODE = import.meta.env.VITE_APP_PASSCODE ?? "";

const CURRENCIES: [string, string][] = [
  ["USD", "미국 달러"], ["THB", "태국 바트"], ["PHP", "필리핀 페소"], ["VND", "베트남 동"], ["JPY", "일본 엔"],
  ["CNY", "중국 위안"], ["TWD", "대만 달러"], ["KHR", "캄보디아 리엘"], ["LAK", "라오스 킵"], ["MNT", "몽골 투그릭"],
  ["IDR", "인도네시아 루피아"], ["MYR", "말레이시아 링깃"], ["SGD", "싱가포르 달러"], ["NPR", "네팔 루피"], ["INR", "인도 루피"],
  ["KZT", "카자흐스탄 텡게"], ["UZS", "우즈베키스탄 숨"], ["EUR", "유로"], ["GBP", "영국 파운드"], ["AUD", "호주 달러"],
  ["KES", "케냐 실링"], ["TZS", "탄자니아 실링"], ["UGX", "우간다 실링"],
];
const money = (amount: number) => new Intl.NumberFormat("ko-KR").format(Math.round(amount)) + "원";
const localMoney = (amount: number, code: string) => `${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 }).format(amount)} ${code}`;
const dateLabel = (date: string) => new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short" }).format(new Date(`${date}T00:00:00`));
const shortDate = (date: string) => new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00`));
const todayISO = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
/** 비밀번호 원문 대신 해시만 localStorage에 남깁니다. 비밀번호를 바꾸면 기존 인증이 자동 해제됩니다. */
const hashPasscode = (value: string) => {
  let hash = 2166136261;
  for (const char of `trip-ledger:${value}`) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  return (hash >>> 0).toString(36);
};
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
interface AuthorRow { key: string; original: string | null; name: string }
const nextTeacherName = (names: string[]) => {
  let index = names.length + 1;
  while (names.includes(`교사${index}`)) index += 1;
  return `교사${index}`;
};
const storageGet = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const storageSet = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private mode */ }
};

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<IconName, React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    list: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>,
    receipt: <><path d="M5 3h14v18l-3-2-4 2-4-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
    chart: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 6-7" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4L7.3 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2Z" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    camera: <><path d="M14 4h-4L8 7H4v13h16V7h-4z" /><circle cx="12" cy="13" r="3.5" /></>,
    upload: <><path d="M12 16V4m-5 5 5-5 5 5" /><path d="M4 16v4h16v-4" /></>,
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M16 15h.01" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3" /></>,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.8 2.8 0 0 0-4-4L4 15z" /></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 17v4h16v-4" /></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11" /><path d="m9 12 2 2 4-4" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const palette = ["#6374e8", "#de9c4a", "#d77889", "#44a58d", "#9271d1", "#58a4d5"];
  const color = palette[[...name].reduce((sum, char) => sum + char.codePointAt(0)!, 0) % palette.length];
  return <span className={`avatar avatar-${size}`} style={{ backgroundColor: color }}>{name.slice(0, 1) || "?"}</span>;
}

/* ===================== 1. 공용 비밀번호 잠금 ===================== */
function App() {
  const [unlocked, setUnlocked] = useState(() => !PASSCODE || storageGet(AUTH_KEY) === hashPasscode(PASSCODE));
  if (!supabaseConfigured) return <SetupNotice />;
  if (!unlocked) return <PasscodeGate onUnlock={() => setUnlocked(true)} />;
  return <Ledger onLock={() => { storageSet(AUTH_KEY, null); setUnlocked(false); }} />;
}

function SetupNotice() {
  return <div className="auth-page"><div className="auth-card"><div className="brand-lockup"><span className="brand-mark">✈</span><span>비전트립 장부</span></div>
    <div className="auth-hero"><h1>환경변수 설정이<br /><span>필요해요.</span></h1><p><code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code>, <code>VITE_APP_PASSCODE</code>를 .env.local 또는 Vercel 환경변수에 등록한 뒤 다시 빌드해 주세요.</p></div></div></div>;
}

function PasscodeGate({ onUnlock }: { onUnlock: () => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (value.trim() === PASSCODE) {
      storageSet(AUTH_KEY, hashPasscode(PASSCODE));
      onUnlock();
    } else {
      setError("입장 비밀번호가 맞지 않아요.");
      setValue("");
    }
  };
  return (
    <div className="auth-page">
      <div className="auth-scenery"><span className="float-shape shape-one" /><span className="float-shape shape-two" /><span className="float-shape shape-three" /></div>
      <div className="auth-card">
        <div className="brand-lockup"><span className="brand-mark">✈</span><span>비전트립 장부</span></div>
        <div className="auth-hero">
          <span className="eyebrow"><Icon name="lock" size={15} /> 담당자 전용</span>
          <h1>함께 쓰는<br /><span>비전트립 공동 장부</span></h1>
          <p>공유받은 입장 비밀번호를 입력해 주세요.<br />이 기기에서는 한 번만 입력하면 됩니다.</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label className="field"><span>입장 비밀번호</span><input type="password" inputMode="text" autoComplete="current-password" value={value} onChange={(event) => { setValue(event.target.value); setError(""); }} autoFocus required /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="button button-primary auth-start" type="submit">입장하기 <Icon name="arrow" size={18} /></button>
        </form>
      </div>
    </div>
  );
}

/* ===================== 2. 장부 본 화면 ===================== */
interface EntryForm {
  date: string;
  merchant: string;
  category: Category;
  currency: CurrencyMode;
  amount: string;
  rate: string;
  memo: string;
  author: string;
}

const emptyEntry = (settings: TripSettings): EntryForm => ({
  date: todayISO(),
  merchant: "",
  category: "식비",
  currency: "LOCAL",
  amount: "",
  rate: String(settings.exchangeRate),
  memo: "",
  author: storageGet(AUTHOR_KEY) ?? "",
});

function Ledger({ onLock }: { onLock: () => void }) {
  const [settings, setSettings] = useState<TripSettings>(DEFAULT_SETTINGS);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState("불러오는 중");
  const [page, setPage] = useState<Page>("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("전체");
  const [filterAuthor, setFilterAuthor] = useState("전체");
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<"settings" | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [entry, setEntry] = useState<EntryForm>(() => emptyEntry(DEFAULT_SETTINGS));
  const [editing, setEditing] = useState<Expense | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [keepExistingReceipt, setKeepExistingReceipt] = useState(true);
  const [saving, setSaving] = useState<"" | "압축 중" | "업로드 중" | "저장 중">("");
  const [settingsForm, setSettingsForm] = useState({ tripName: "", currencyCode: "", exchangeRate: "", budgetKrw: "", authors: [] as AuthorRow[] });
  const [scanning, setScanning] = useState(false);
  const scanRequestRef = useRef(0);
  const [rateStatus, setRateStatus] = useState("");
  const rateRequestRef = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setSyncStatus("불러오는 중");
    try {
      const [nextSettings, nextExpenses] = await Promise.all([loadSettings(), listExpenses()]);
      setSettings(nextSettings);
      setExpenses(nextExpenses);
      setSyncStatus(`동기화됨 · ${new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" }).format(new Date())}`);
      return nextSettings;
    } catch (error) {
      setSyncStatus("연결 실패");
      setToast(error instanceof Error ? error.message : "데이터를 불러오지 못했어요.");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh().then((loaded) => { if (loaded) setEntry((current) => ({ ...current, rate: String(loaded.exchangeRate) })); });
    // 다른 담당자가 입력한 내용을 앱으로 돌아올 때마다 다시 불러옵니다.
    const onFocus = () => { if (document.visibilityState === "visible") void refresh(true); };
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => () => { if (receiptPreview?.startsWith("blob:")) URL.revokeObjectURL(receiptPreview); }, [receiptPreview]);

  /* ---------- 계산 (모두 원화 기준) ---------- */
  const totalKrw = expenses.reduce((sum, expense) => sum + expense.krwAmount, 0);
  const remaining = settings.budgetKrw - totalKrw;
  const todayTotal = expenses.filter((expense) => expense.date === todayISO()).reduce((sum, expense) => sum + expense.krwAmount, 0);
  const authorOptions = useMemo(() => [...new Set([...settings.authors, ...expenses.map((expense) => expense.author)])], [settings.authors, expenses]);
  const filteredExpenses = expenses.filter((expense) =>
    (filterCategory === "전체" || expense.category === filterCategory) &&
    (filterAuthor === "전체" || expense.author === filterAuthor) &&
    `${expense.merchant} ${expense.memo}`.toLowerCase().includes(query.toLowerCase()),
  );
  const categoryTotals = CATEGORIES.map((category) => ({
    category,
    amount: expenses.filter((expense) => expense.category === category).reduce((sum, expense) => sum + expense.krwAmount, 0),
  })).filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount);
  const authorTotals = authorOptions.map((author) => ({
    author,
    amount: expenses.filter((expense) => expense.author === author).reduce((sum, expense) => sum + expense.krwAmount, 0),
    count: expenses.filter((expense) => expense.author === author).length,
  })).filter((item) => item.count > 0).sort((a, b) => b.amount - a.amount);

  const entryAmount = Number(entry.amount) || 0;
  const entryRate = Number(entry.rate) || 0;
  const entryKrw = entry.currency === "LOCAL" ? toKrw(entryAmount, entryRate) : Math.round(entryAmount);

  /* ---------- 내비게이션 ---------- */
  const switchPage = (next: Page) => { setPage(next); setMenuOpen(false); };
  const resetEntry = () => {
    scanRequestRef.current += 1;
    setScanning(false);
    setEditing(null);
    setEntry(emptyEntry(settings));
    setReceiptFile(null);
    setReceiptPreview(null);
    setKeepExistingReceipt(true);
  };
  const startNewEntry = () => { resetEntry(); switchPage("receipt"); };
  const startEdit = (expense: Expense) => {
    setEditing(expense);
    setEntry({
      date: expense.date,
      merchant: expense.merchant,
      category: expense.category,
      currency: expense.currency,
      amount: String(expense.currency === "LOCAL" ? expense.localAmount ?? "" : expense.krwAmount),
      rate: String(expense.exchangeRate ?? settings.exchangeRate),
      memo: expense.memo,
      author: expense.author,
    });
    setReceiptFile(null);
    setReceiptPreview(expense.receiptUrl);
    setKeepExistingReceipt(true);
    switchPage("receipt");
  };

  /* ---------- 영수증 선택 ---------- */
  const onReceiptFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setToast("이미지 파일만 첨부할 수 있어요.");
      return;
    }
    setReceiptFile(file);
    setReceiptPreview(URL.createObjectURL(file));
    void autoFillFromReceipt(file);
  };
  /** 사진을 AI로 읽어 사용처·날짜·금액·통화·분류·메모를 자동으로 채웁니다. 작성자는 건드리지 않습니다. */
  const autoFillFromReceipt = async (file: File) => {
    const request = ++scanRequestRef.current;
    setScanning(true);
    try {
      const blob = await compressImage(file, 1000, 0.75);
      const result = await scanReceipt(blob, settings.currencyCode);
      if (request !== scanRequestRef.current) return;
      if (!result.merchant && !result.total) {
        setToast("영수증 내용을 읽지 못했어요. 직접 입력해 주세요.");
        return;
      }
      const isKrw = result.currency === "KRW";
      const otherCurrency = !isKrw && result.currency && result.currency !== settings.currencyCode;
      setEntry((current) => ({
        ...current,
        merchant: result.merchant || current.merchant,
        date: result.date || current.date,
        category: (CATEGORIES as string[]).includes(result.category) ? result.category as Category : current.category,
        currency: isKrw ? "KRW" : "LOCAL",
        amount: result.total ? String(result.total) : current.amount,
        memo: result.memo || current.memo,
      }));
      setToast(otherCurrency
        ? `영수증 통화가 ${result.currency}로 보여요. 설정 통화(${settings.currencyCode})와 달라요. 금액을 확인해 주세요.`
        : "영수증 내용을 자동으로 채웠어요. 확인 후 저장해 주세요.");
    } catch (error) {
      if (request === scanRequestRef.current) setToast(error instanceof Error ? error.message : "영수증을 인식하지 못했어요.");
    } finally {
      if (request === scanRequestRef.current) setScanning(false);
    }
  };
  const clearReceipt = () => {
    scanRequestRef.current += 1;
    setScanning(false);
    setReceiptFile(null);
    setReceiptPreview(null);
    setKeepExistingReceipt(false);
  };

  /* ---------- 저장 / 삭제 ---------- */
  const saveEntry = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const author = entry.author.trim();
    if (!entry.merchant.trim()) return setToast("사용처를 입력해 주세요.");
    if (entryAmount <= 0) return setToast("금액을 입력해 주세요.");
    if (entry.currency === "LOCAL" && entryRate <= 0) return setToast("적용 환율을 확인해 주세요.");
    if (!author) return setToast("작성자를 선택하거나 입력해 주세요.");

    let uploaded: { url: string; path: string } | null = null;
    try {
      if (receiptFile) {
        setSaving("압축 중");
        const blob = await compressImage(receiptFile, 1000, 0.75);
        setSaving("업로드 중");
        uploaded = await uploadReceipt(blob);
      }
      setSaving("저장 중");
      const keepOld = editing && keepExistingReceipt && !uploaded;
      const input: ExpenseInput = {
        date: entry.date,
        merchant: entry.merchant.trim(),
        category: entry.category,
        currency: entry.currency,
        localAmount: entry.currency === "LOCAL" ? entryAmount : null,
        exchangeRate: entry.currency === "LOCAL" ? entryRate : null,
        krwAmount: entryKrw,
        memo: entry.memo.trim(),
        author,
        receiptUrl: uploaded?.url ?? (keepOld ? editing.receiptUrl : null),
        receiptPath: uploaded?.path ?? (keepOld ? editing.receiptPath : null),
      };
      if (editing) {
        const saved = await updateExpense(editing.id, input);
        if (editing.receiptPath && editing.receiptPath !== saved.receiptPath) void removeReceipt(editing.receiptPath);
        setExpenses((current) => current.map((item) => item.id === saved.id ? saved : item));
      } else {
        const saved = await createExpense(input);
        setExpenses((current) => [saved, ...current].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)));
      }
      storageSet(AUTHOR_KEY, author);
      setToast(editing ? "내역을 수정했어요." : "지출을 저장했어요.");
      resetEntry();
      setPage("expenses");
    } catch (error) {
      if (uploaded) void removeReceipt(uploaded.path);
      setToast(error instanceof Error ? error.message : "저장하지 못했어요. 네트워크를 확인해 주세요.");
    } finally {
      setSaving("");
    }
  };

  const removeExpense = async (expense: Expense) => {
    if (!window.confirm(`${expense.merchant} ${money(expense.krwAmount)} 내역을 삭제할까요?\n모든 담당자의 장부에서 삭제됩니다.`)) return;
    try {
      await deleteExpense(expense);
      setExpenses((current) => current.filter((item) => item.id !== expense.id));
      setToast("내역을 삭제했어요.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "삭제하지 못했어요.");
    }
  };

  /* ---------- 설정 (환율·예산·작성자) ---------- */
  const openSettings = () => {
    setSettingsForm({
      tripName: settings.tripName,
      currencyCode: settings.currencyCode,
      exchangeRate: String(settings.exchangeRate),
      budgetKrw: String(settings.budgetKrw),
      authors: settings.authors.map((name) => ({ key: uid(), original: name, name })),
    });
    setRateStatus("");
    setModal("settings");
    setMenuOpen(false);
  };
  /** 통화 코드를 넣으면 오늘 환율(1 현지화폐 = ?원)을 자동으로 채웁니다. */
  const loadLiveRate = async (code: string) => {
    const currency = code.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) return;
    const request = ++rateRequestRef.current;
    setRateStatus("오늘 환율을 불러오는 중…");
    try {
      const { rate, updatedAt } = await fetchKrwRate(currency);
      if (request !== rateRequestRef.current) return;
      setSettingsForm((current) => current.currencyCode.trim().toUpperCase() === currency ? { ...current, exchangeRate: String(rate) } : current);
      setRateStatus(`✓ 1 ${currency} = ${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 4 }).format(rate)}원 자동 적용 (${new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(updatedAt))} 기준 시장 환율 · 직접 수정 가능)`);
    } catch (error) {
      if (request !== rateRequestRef.current) return;
      setRateStatus(error instanceof Error ? error.message : "환율을 불러오지 못했어요.");
    }
  };
  const submitSettings = async (event: FormEvent) => {
    event.preventDefault();
    const next: TripSettings = {
      tripName: settingsForm.tripName.trim() || DEFAULT_SETTINGS.tripName,
      currencyCode: settingsForm.currencyCode.trim().toUpperCase() || "USD",
      exchangeRate: Number(settingsForm.exchangeRate),
      budgetKrw: Math.max(0, Number(settingsForm.budgetKrw) || 0),
      authors: [...new Set(settingsForm.authors.map((row) => row.name.trim()).filter(Boolean))],
    };
    if (!(next.exchangeRate > 0)) return setToast("기준 환율은 0보다 커야 해요.");
    if (!next.authors.length) return setToast("작성자를 한 명 이상 넣어 주세요.");
    // 이름을 바꾼 사람은 기존 지출 내역의 작성자 이름도 함께 바꿉니다.
    const renames = settingsForm.authors
      .filter((row) => row.original && row.name.trim() && row.name.trim() !== row.original)
      .map((row) => ({ from: row.original!, to: row.name.trim() }));
    try {
      await saveSettings(next);
      for (const { from, to } of renames) await renameAuthor(from, to);
      if (renames.length) {
        setExpenses((current) => current.map((item) => {
          const hit = renames.find((rename) => rename.from === item.author);
          return hit ? { ...item, author: hit.to } : item;
        }));
        setEntry((current) => {
          const hit = renames.find((rename) => rename.from === current.author);
          return hit ? { ...current, author: hit.to } : current;
        });
        const saved = storageGet(AUTHOR_KEY);
        const hit = renames.find((rename) => rename.from === saved);
        if (hit) storageSet(AUTHOR_KEY, hit.to);
      }
      setSettings(next);
      if (!editing) setEntry((current) => ({ ...current, rate: String(next.exchangeRate) }));
      setModal(null);
      setToast("설정을 저장했어요. 모든 담당자에게 적용됩니다.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "설정을 저장하지 못했어요.");
    }
  };

  const [exporting, setExporting] = useState(false);
  const downloadExcel = async () => {
    setExporting(true);
    try {
      await exportExcel(expenses, settings);
      setToast("엑셀 장부를 내려받았어요.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "엑셀 파일을 만들지 못했어요.");
    } finally {
      setExporting(false);
    }
  };

  const navItems: { id: Page; label: string; icon: IconName }[] = [
    { id: "home", label: "대시보드", icon: "home" },
    { id: "expenses", label: "지출 내역", icon: "list" },
    { id: "receipt", label: "지출 기록", icon: "receipt" },
    { id: "budget", label: "예산·리포트", icon: "chart" },
  ];
  const listProps = { currencyCode: settings.currencyCode, onEdit: startEdit, onDelete: removeExpense, onViewReceipt: setViewerUrl };
  const rateLabel = `1 ${settings.currencyCode} = ${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 4 }).format(settings.exchangeRate)}원`;

  if (loading) return <div className="auth-page"><div className="auth-card auth-loading">장부를 불러오고 있어요…</div></div>;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <button className="brand-lockup brand-button" onClick={() => switchPage("home")}><span className="brand-mark">✈</span><span>비전트립<small>공동 장부</small></span></button>
        <div className="sidebar-ledger-label">현재 장부</div>
        <div className="ledger-select-wrap"><span className="ledger-symbol group"><Icon name="users" size={17} /></span><strong className="ledger-name">{settings.tripName}</strong></div>
        <nav className="side-nav" aria-label="주 메뉴">
          {navItems.map((item) => <button key={item.id} className={`nav-link ${page === item.id ? "active" : ""}`} onClick={() => item.id === "receipt" ? startNewEntry() : switchPage(item.id)}>
            <Icon name={item.icon} size={19} /><span>{item.label}</span>
          </button>)}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-link" onClick={openSettings}><Icon name="settings" size={19} /><span>환율·예산 설정</span></button>
          <button className="nav-link" onClick={onLock}><Icon name="logout" size={19} /><span>이 기기 잠그기</span></button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="메뉴 열기" onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} /></button>
          <div className="breadcrumb"><span>{settings.tripName}</span><Icon name="chevron" size={14} /><strong>{navItems.find((item) => item.id === page)?.label}</strong></div>
          <div className="topbar-actions">
            <button className="top-invite rate-chip" onClick={openSettings} title="기준 환율 변경"><Icon name="settings" size={16} /> 기준 환율 <b>{rateLabel}</b></button>
            <button className="icon-button" aria-label="새로고침" title="다른 담당자 입력 불러오기" onClick={() => void refresh()}><Icon name="refresh" size={18} /></button>
          </div>
        </header>

        <main className="page-content">
          {page === "home" && <section>
            <div className="page-heading heading-with-controls">
              <div><span className="eyebrow"><span className="eyebrow-dot" /> 함께 관리하는 비전트립 장부</span><h1>{settings.tripName}</h1><p>모든 금액은 원화(KRW) 기준이에요. 기준 환율 {rateLabel}</p></div>
              <div className="heading-actions"><button className="button button-primary" onClick={startNewEntry}><Icon name="plus" size={18} /> 지출 기록</button></div>
            </div>
            <div className="overview-grid">
              <div className="overview-main">
                <article className="hero-card">
                  <div className="hero-glow" />
                  <div className="hero-top"><span className="hero-label"><span className="hero-label-icon"><Icon name="wallet" size={15} /></span> 총 지출 (원화 환산)</span><span className="hero-period">{expenses.length}건</span></div>
                  <div className="hero-total">{money(totalKrw)}</div>
                  <div className="hero-bottom">
                    <div className="hero-budget"><div className="hero-budget-text"><span>예산 사용</span><b>{settings.budgetKrw ? Math.round(totalKrw / settings.budgetKrw * 100) : 0}%</b></div><div className="progress-track"><span style={{ width: `${Math.min(100, settings.budgetKrw ? totalKrw / settings.budgetKrw * 100 : 0)}%` }} /></div><div className="hero-budget-text hero-budget-foot"><span>잔액 <b className={remaining < 0 ? "text-warn" : ""}>{money(remaining)}</b></span><span>전체 예산 {money(settings.budgetKrw)}</span></div></div>
                    <div className="hero-today"><span>오늘 지출</span><strong>{money(todayTotal)}</strong><small>{expenses.filter((expense) => expense.date === todayISO()).length}건 기록</small></div>
                  </div>
                </article>
                <div className="section-title-row"><div><h2>최근 지출</h2><p>담당자들이 입력한 최신 기록이에요</p></div><button className="text-button" onClick={() => switchPage("expenses")}>전체 보기 <Icon name="arrow" size={15} /></button></div>
                <ExpenseList expenses={expenses.slice(0, 5)} {...listProps} />
              </div>
              <div className="overview-aside">
                <article className="panel category-panel">
                  <div className="panel-heading"><div><h2>분류별 지출</h2><p>원화 기준</p></div></div>
                  {categoryTotals.length ? <><div className="donut-wrap"><div className="donut" style={{ background: `conic-gradient(${categoryTotals.map((item, index) => {
                    const start = categoryTotals.slice(0, index).reduce((sum, category) => sum + category.amount, 0) / totalKrw * 100;
                    const end = start + item.amount / totalKrw * 100;
                    return `${CATEGORY_COLORS[item.category]} ${start}% ${end}%`;
                  }).join(", ")})` }}><div><strong>{categoryTotals.length}</strong><span>분류</span></div></div><div className="donut-legend">
                    {categoryTotals.slice(0, 5).map((item) => <div className="legend-row" key={item.category}><i style={{ background: CATEGORY_COLORS[item.category] }} /><span>{item.category}</span><b>{Math.round(item.amount / Math.max(totalKrw, 1) * 100)}%</b></div>)}
                  </div></div><div className="category-total-row"><span>가장 많이 쓴 곳</span><b>{categoryTotals[0].category} · {money(categoryTotals[0].amount)}</b></div></> : <EmptyState title="아직 기록이 없어요" detail="첫 지출을 기록하면 분류별 합계를 볼 수 있어요." />}
                </article>
                <article className="panel">
                  <div className="panel-heading"><div><h2>작성자별 입력</h2><p>누가 얼마를 기록했는지</p></div></div>
                  {authorTotals.length ? <div className="author-totals">{authorTotals.map((item) => <div className="author-total-row" key={item.author}><Avatar name={item.author} size="sm" /><span>{item.author} <small>{item.count}건</small></span><b>{money(item.amount)}</b></div>)}</div> : <EmptyState title="입력 기록 없음" detail="지출을 기록하면 작성자별 합계가 표시돼요." />}
                </article>
              </div>
            </div>
          </section>}

          {page === "expenses" && <section>
            <div className="page-heading heading-with-controls"><div><span className="eyebrow"><span className="eyebrow-dot" /> 모든 담당자 공유</span><h1>지출 내역</h1><p>현지 금액과 원화 환산 금액을 함께 보여드려요. 합계 {money(filteredExpenses.reduce((sum, expense) => sum + expense.krwAmount, 0))}</p></div><div className="heading-actions"><button className="button button-secondary" onClick={downloadExcel} disabled={exporting}><Icon name="download" size={17} /> {exporting ? "만드는 중…" : "엑셀 내보내기"}</button><button className="button button-primary" onClick={startNewEntry}><Icon name="plus" size={18} /> 지출 기록</button></div></div>
            <div className="filter-toolbar">
              <label className="search-field"><Icon name="search" size={17} /><input placeholder="사용처나 메모 검색" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
              <div className="toolbar-right">
                <select className="category-select" value={filterAuthor} onChange={(event) => setFilterAuthor(event.target.value)}><option value="전체">작성자 전체</option>{authorOptions.map((author) => <option key={author}>{author}</option>)}</select>
                <select className="category-select" value={filterCategory} onChange={(event) => setFilterCategory(event.target.value)}><option value="전체">분류 전체</option>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select>
              </div>
            </div>
            <ExpenseList expenses={filteredExpenses} {...listProps} showDate />
          </section>}

          {page === "receipt" && <section>
            <div className="page-heading"><span className="eyebrow"><span className="eyebrow-dot" /> {editing ? "EDIT" : "NEW EXPENSE"}</span><h1>{editing ? "지출 내역 수정" : "지출 기록하기"}</h1><p>현지 화폐로 입력하면 기준 환율로 원화가 자동 계산돼요.</p></div>
            <div className="receipt-layout">
              <div className="receipt-left">
                <div className={`upload-card ${receiptPreview ? "has-receipt" : ""}`}>
                  <div className="upload-card-head"><span className="upload-icon"><Icon name="camera" size={20} /></span><div><strong>영수증 사진 (선택)</strong><span>찍으면 AI가 내용을 자동으로 채워요</span></div></div>
                  {receiptPreview ? <div className="receipt-preview"><img src={receiptPreview} alt="영수증 미리보기" /><div className="receipt-preview-caption"><span><Icon name="image" size={15} /> {receiptFile?.name ?? "저장된 영수증"}</span><button type="button" onClick={clearReceipt}>사진 빼기</button></div></div> :
                    <button type="button" className="drop-zone" onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) onReceiptFile({ target: { files: [file], value: "" } } as unknown as ChangeEvent<HTMLInputElement>); }}>
                      <span className="drop-icon"><Icon name="upload" size={21} /></span><strong>영수증 사진을 끌어놓거나</strong><span>파일 찾아보기</span><small>카메라로 촬영하거나 앨범에서 선택하세요</small>
                    </button>}
                  <div className="upload-actions"><button type="button" className="button button-secondary" onClick={() => cameraInput.current?.click()}><Icon name="camera" size={17} /> 사진 촬영</button><button type="button" className="button button-secondary" onClick={() => fileInput.current?.click()}><Icon name="image" size={17} /> 앨범에서 선택</button></div>
                  <input ref={fileInput} className="visually-hidden" type="file" accept="image/*" onChange={onReceiptFile} />
                  <input ref={cameraInput} className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={onReceiptFile} />
                  <div className="privacy-hint"><Icon name="shield" size={14} /> 느린 와이파이에서도 빠르도록 압축 후 업로드해요.</div>
                </div>
              </div>
              <form className="receipt-form panel" onSubmit={saveEntry}>
                {scanning && <div className="scanning"><span className="spinner" /><strong>영수증을 읽고 있어요</strong><small>사용처, 날짜, 금액을 자동으로 채우는 중… (직접 입력해도 돼요)</small></div>}
                <div className="form-grid">
                  <label className="field"><span>결제 날짜</span><input type="date" value={entry.date} onChange={(event) => setEntry({ ...entry, date: event.target.value })} required /></label>
                  <label className="field"><span>분류</span><select value={entry.category} onChange={(event) => setEntry({ ...entry, category: event.target.value as Category })}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
                </div>
                <label className="field"><span>사용처</span><input value={entry.merchant} onChange={(event) => setEntry({ ...entry, merchant: event.target.value })} placeholder="예: 현지 식당, 버스 대절" maxLength={100} required /></label>

                <div className="field"><span>통화</span>
                  <div className="segmented" role="radiogroup" aria-label="통화 선택">
                    <button type="button" role="radio" aria-checked={entry.currency === "LOCAL"} className={entry.currency === "LOCAL" ? "active" : ""} onClick={() => setEntry({ ...entry, currency: "LOCAL" })}>현지 화폐 ({settings.currencyCode})</button>
                    <button type="button" role="radio" aria-checked={entry.currency === "KRW"} className={entry.currency === "KRW" ? "active" : ""} onClick={() => setEntry({ ...entry, currency: "KRW" })}>원화 (KRW)</button>
                  </div>
                </div>
                <div className="form-grid">
                  <label className="field"><span>금액</span><div className="amount-input"><input type="number" inputMode="decimal" min="0" step={entry.currency === "LOCAL" ? "0.01" : "1"} value={entry.amount} onChange={(event) => setEntry({ ...entry, amount: event.target.value })} placeholder="0" required /><span>{entry.currency === "LOCAL" ? settings.currencyCode : "원"}</span></div></label>
                  {entry.currency === "LOCAL" && <label className="field"><span>적용 환율 <small>1 {settings.currencyCode} =</small></span><div className="amount-input"><input type="number" inputMode="decimal" min="0" step="0.0001" value={entry.rate} onChange={(event) => setEntry({ ...entry, rate: event.target.value })} required /><span>원</span></div></label>}
                </div>
                <div className="krw-preview" aria-live="polite">
                  <span>원화 환산 금액</span>
                  <strong>{money(entryKrw)}</strong>
                  {entry.currency === "LOCAL" && <small>{localMoney(entryAmount, settings.currencyCode)} × {new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 4 }).format(entryRate)}원</small>}
                </div>

                <div className="field"><span>작성자</span>
                  <div className="author-chips">
                    {settings.authors.map((name) => <button type="button" key={name} className={entry.author === name ? "active" : ""} onClick={() => setEntry({ ...entry, author: name })}>{name}</button>)}
                  </div>
                  <input value={entry.author} onChange={(event) => setEntry({ ...entry, author: event.target.value })} placeholder="버튼에 없으면 직접 입력" maxLength={30} />
                </div>
                <label className="field"><span>메모 <small>선택 입력</small></span><input value={entry.memo} onChange={(event) => setEntry({ ...entry, memo: event.target.value })} placeholder="예: 학생 20명 점심" /></label>
                <div className="form-foot">
                  {editing ? <button type="button" className="button button-secondary" onClick={() => { resetEntry(); switchPage("expenses"); }}>수정 취소</button> : <span>저장하면 모든 담당자 화면에 반영돼요.</span>}
                  <button className="button button-primary" type="submit" disabled={Boolean(saving)}>{saving ? <><span className="spinner small" /> {saving}…</> : <><Icon name="check" size={17} /> {editing ? "수정 저장" : "지출 저장하기"}</>}</button>
                </div>
              </form>
            </div>
          </section>}

          {page === "budget" && <section>
            <div className="page-heading heading-with-controls"><div><span className="eyebrow"><span className="eyebrow-dot" /> BUDGET</span><h1>예산과 지출 리포트</h1><p>전체 예산 대비 사용 현황 (원화 기준)</p></div><button className="button button-secondary" onClick={openSettings}><Icon name="settings" size={17} /> 환율·예산 설정</button></div>
            <div className="budget-summary-grid">
              <article className="budget-highlight"><span className="budget-highlight-icon"><Icon name="wallet" size={20} /></span><span>전체 예산</span><strong>{money(settings.budgetKrw)}</strong><small>{rateLabel}</small><div className="budget-bar"><i style={{ width: `${Math.min(100, totalKrw / Math.max(settings.budgetKrw, 1) * 100)}%` }} /></div></article>
              <article className="budget-stat"><span className="stat-icon mint"><Icon name="chart" size={18} /></span><span>현재까지 사용</span><strong>{money(totalKrw)}</strong><small>{expenses.length}건</small></article>
              <article className="budget-stat"><span className="stat-icon peach"><Icon name="sparkles" size={18} /></span><span>잔액</span><strong className={remaining < 0 ? "text-warn" : ""}>{money(remaining)}</strong><small>{remaining < 0 ? "예산을 초과했어요" : `${settings.budgetKrw ? Math.round(remaining / settings.budgetKrw * 100) : 0}% 남음 · 약 ${localMoney(Math.floor(remaining / settings.exchangeRate), settings.currencyCode)}`}</small></article>
            </div>
            <div className="report-grid">
              <article className="panel report-panel"><div className="panel-heading"><div><h2>분류별 사용 금액</h2><p>원화 환산 기준</p></div><span className="report-total">{money(totalKrw)}</span></div>
                {categoryTotals.length ? <div className="category-bars">{categoryTotals.map((item) => <div className="category-bar-row" key={item.category}><span className="category-dot" style={{ backgroundColor: CATEGORY_COLORS[item.category] }} /><span className="bar-label">{item.category}</span><div className="bar-track"><i style={{ width: `${Math.max(3, item.amount / categoryTotals[0].amount * 100)}%`, background: CATEGORY_COLORS[item.category] }} /></div><b>{money(item.amount)}</b><small>{Math.round(item.amount / totalKrw * 100)}%</small></div>)}</div> : <EmptyState title="지출 기록이 필요해요" detail="지출을 등록하면 리포트가 나타나요." />}
              </article>
              <article className="panel report-panel"><div className="panel-heading"><div><h2>날짜별 지출</h2><p>원화 기준</p></div></div>
                {expenses.length ? <div className="category-bars">{Object.entries(expenses.reduce<Record<string, number>>((result, expense) => { result[expense.date] = (result[expense.date] ?? 0) + expense.krwAmount; return result; }, {})).sort(([a], [b]) => a.localeCompare(b)).map(([date, amount], _index, all) => <div className="category-bar-row" key={date}><span className="category-dot" style={{ backgroundColor: "#6274e8" }} /><span className="bar-label">{shortDate(date)}</span><div className="bar-track"><i style={{ width: `${Math.max(3, amount / Math.max(...all.map(([, value]) => value)) * 100)}%`, background: "#6274e8" }} /></div><b>{money(amount)}</b><small /></div>)}</div> : <EmptyState title="기록 없음" detail="지출을 등록하면 날짜별 합계가 보여요." />}
              </article>
            </div>
          </section>}
        </main>
        <footer className="app-footer"><span>{settings.tripName} · 공동 장부</span><span><i /> {syncStatus} <button onClick={() => void refresh()}>새로고침</button> <button onClick={onLock}>잠그기</button></span></footer>
      </div>

      <nav className="mobile-nav" aria-label="하단 메뉴">
        {navItems.map((item) => <button className={page === item.id ? "active" : ""} key={item.id} onClick={() => item.id === "receipt" ? startNewEntry() : switchPage(item.id)}><Icon name={item.icon} size={19} /><span>{item.label}</span></button>)}
        <button onClick={openSettings}><Icon name="settings" size={19} /><span>설정</span></button>
      </nav>
      {menuOpen && <button className="mobile-scrim" aria-label="메뉴 닫기" onClick={() => setMenuOpen(false)} />}

      {modal === "settings" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><div className="modal-card" role="dialog" aria-modal="true">
        <div className="modal-heading"><div><span className="modal-icon"><Icon name="settings" size={18} /></span><h2>환율·예산 설정</h2></div><button className="icon-button" aria-label="닫기" onClick={() => setModal(null)}><Icon name="close" /></button></div>
        <form className="modal-form" onSubmit={submitSettings}>
          <p>여기서 바꾼 값은 서버에 저장되어 모든 담당자에게 똑같이 적용돼요. 이미 저장된 지출은 저장 당시 환율을 유지합니다.</p>
          <label className="field"><span>장부 이름</span><input value={settingsForm.tripName} onChange={(event) => setSettingsForm({ ...settingsForm, tripName: event.target.value })} maxLength={40} /></label>
          <div className="form-grid">
            <label className="field"><span>현지 화폐</span><input list="currency-list" value={settingsForm.currencyCode} onChange={(event) => {
              const code = event.target.value.toUpperCase();
              setSettingsForm({ ...settingsForm, currencyCode: code });
              if (/^[A-Z]{3}$/.test(code)) void loadLiveRate(code);
            }} placeholder="THB, PHP, VND…" maxLength={3} autoCapitalize="characters" required />
              <datalist id="currency-list">{CURRENCIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</datalist></label>
            <label className="field"><span>기준 환율 <small>1 현지화폐 = ?원</small></span><div className="amount-input"><input type="number" inputMode="decimal" min="0" step="0.0001" value={settingsForm.exchangeRate} onChange={(event) => setSettingsForm({ ...settingsForm, exchangeRate: event.target.value })} required /><span>원</span></div></label>
          </div>
          <div className="rate-auto-row"><button type="button" className="button button-secondary" onClick={() => void loadLiveRate(settingsForm.currencyCode)}><Icon name="refresh" size={15} /> 오늘 환율 불러오기</button><small>{rateStatus || "통화를 고르면 오늘 환율이 자동으로 들어가요. 환전한 실제 환율로 고쳐도 됩니다."}</small></div>
          <label className="field"><span>전체 예산 (원화)</span><div className="amount-input"><input type="number" inputMode="numeric" min="0" value={settingsForm.budgetKrw} onChange={(event) => setSettingsForm({ ...settingsForm, budgetKrw: event.target.value })} /><span>원</span></div></label>
          <div className="field"><span>작성자 (교사) <small>이름을 누르면 바로 고칠 수 있어요</small></span>
            <div className="author-editor">
              {settingsForm.authors.map((row, index) => <div className="author-edit-row" key={row.key}>
                <Avatar name={row.name || "?"} size="sm" />
                <input value={row.name} aria-label={`작성자 ${index + 1} 이름`} maxLength={30} placeholder={`교사${index + 1}`} onChange={(event) => setSettingsForm({ ...settingsForm, authors: settingsForm.authors.map((item) => item.key === row.key ? { ...item, name: event.target.value } : item) })} />
                {row.original && row.name.trim() && row.name.trim() !== row.original && <small className="rename-hint">기존 내역도 변경</small>}
                <button type="button" className="icon-button subtle" aria-label={`${row.name} 삭제`} onClick={() => setSettingsForm({ ...settingsForm, authors: settingsForm.authors.filter((item) => item.key !== row.key) })}><Icon name="trash" size={15} /></button>
              </div>)}
              <button type="button" className="small-add" onClick={() => setSettingsForm({ ...settingsForm, authors: [...settingsForm.authors, { key: uid(), original: null, name: nextTeacherName(settingsForm.authors.map((item) => item.name)) }] })}><Icon name="plus" size={14} /> 교사 추가</button>
            </div>
          </div>
          <button className="button button-primary modal-submit" type="submit">모두에게 적용</button>
        </form>
      </div></div>}

      {viewerUrl && <div className="modal-backdrop receipt-viewer" onClick={() => setViewerUrl(null)} role="dialog" aria-modal="true" aria-label="영수증 크게 보기">
        <button className="icon-button viewer-close" aria-label="닫기" onClick={() => setViewerUrl(null)}><Icon name="close" /></button>
        <img src={viewerUrl} alt="영수증" onClick={(event) => event.stopPropagation()} />
        <a href={viewerUrl} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>원본 새 탭으로 열기</a>
      </div>}
      {toast && <div className="toast"><span><Icon name="check" size={16} /></span>{toast}</div>}
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><span><Icon name="receipt" size={20} /></span><strong>{title}</strong><p>{detail}</p></div>;
}

function ExpenseList({ expenses, currencyCode, onEdit, onDelete, onViewReceipt, showDate = false }: {
  expenses: Expense[];
  currencyCode: string;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
  onViewReceipt: (url: string) => void;
  showDate?: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!expenses.length) return <div className="panel no-expenses"><EmptyState title="지출 내역이 없어요" detail="검색 조건을 바꾸거나 새 지출을 기록해 보세요." /></div>;
  const groups = showDate ? expenses.reduce<Record<string, Expense[]>>((result, expense) => {
    (result[expense.date] ??= []).push(expense);
    return result;
  }, {}) : { "최근 기록": expenses };
  return <div className={`expense-groups ${showDate ? "show-dates" : ""}`}>{Object.entries(groups).map(([date, items]) => <section className="expense-date-group" key={date}>
    <div className="expense-date-heading"><span>{date === "최근 기록" ? "최근 기록" : dateLabel(date)}</span><small>{items.length}건 · {money(items.reduce((sum, item) => sum + item.krwAmount, 0))}</small></div>
    <div className="expense-list">{items.map((expense) => <article className="expense-row" key={expense.id}>
      {expense.receiptUrl
        ? <button className="expense-thumb" onClick={() => onViewReceipt(expense.receiptUrl!)} aria-label={`${expense.merchant} 영수증 크게 보기`}><img src={expense.receiptUrl} alt="" loading="lazy" /></button>
        : <div className="expense-category-icon" style={{ color: CATEGORY_COLORS[expense.category], background: `${CATEGORY_COLORS[expense.category]}16` }}><CategorySymbol category={expense.category} /></div>}
      <div className="expense-info"><div className="expense-title-line"><strong>{expense.merchant}</strong>{expense.receiptUrl && <span className="receipt-tag"><Icon name="receipt" size={11} /> 영수증</span>}</div><div className="expense-subline"><span>{expense.category}</span><i /><Avatar name={expense.author} size="sm" /><span>{expense.author}</span><span className="expense-memo">{expense.memo || "메모 없음"}</span></div></div>
      <div className="expense-amount-col">
        <strong>−{money(expense.krwAmount)}</strong>
        <div>{expense.currency === "LOCAL" && expense.localAmount !== null
          ? <span className="local-amount">{localMoney(expense.localAmount, currencyCode)} @{new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 4 }).format(expense.exchangeRate ?? 0)}</span>
          : <span className="local-amount">원화 결제</span>}{showDate && <span>{shortDate(expense.date)}</span>}</div>
      </div>
      <button className="expense-more icon-button subtle" aria-label={`${expense.merchant} 옵션`} onClick={() => setOpenId(openId === expense.id ? null : expense.id)}><Icon name="more" size={18} /></button>
      {openId === expense.id && <div className="expense-popover">
        {expense.receiptUrl && <button onClick={() => { onViewReceipt(expense.receiptUrl!); setOpenId(null); }}><Icon name="image" size={15} /> 영수증 보기</button>}
        <button onClick={() => { onEdit(expense); setOpenId(null); }}><Icon name="edit" size={15} /> 수정하기</button>
        <button className="danger-action" onClick={() => { onDelete(expense); setOpenId(null); }}><Icon name="trash" size={15} /> 삭제하기</button>
      </div>}
    </article>)}</div>
  </section>)}</div>;
}

function CategorySymbol({ category }: { category: Category }) {
  const symbols: Record<Category, string> = { 식비: "🍚", 간식: "🥤", 교통: "🚌", 숙박: "🏨", "입장·체험": "🎟", "사역·선교": "✝", 기타: "✦" };
  return <span aria-hidden="true">{symbols[category]}</span>;
}

export default App;
