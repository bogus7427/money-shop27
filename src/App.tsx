import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AppData,
  canEdit,
  CATEGORIES,
  Category,
  CATEGORY_COLORS,
  createInitialData,
  Expense,
  Ledger,
  Member,
  ReceiptItem,
  ROLE_LABELS,
  Role,
} from "./types";
import {
  ApiError,
  getCurrentSession,
  loadAccountData,
  loginAccount,
  logoutAccount,
  registerAccount,
  saveAccountData,
} from "./cloud";

type Page = "home" | "expenses" | "receipt" | "budget" | "settlement" | "members";
type AuthMode = "demo" | "cloud" | null;
type AuthAction = "login" | "register";
type IconName =
  | "home" | "list" | "receipt" | "chart" | "users" | "settings" | "plus"
  | "search" | "bell" | "chevron" | "camera" | "upload" | "arrow" | "calendar"
  | "more" | "close" | "check" | "sparkles" | "wallet" | "copy" | "trash"
  | "edit" | "download" | "lock" | "logout" | "image" | "shield" | "menu";

const STORE_KEY = "moa-ledger-demo-v1";
const money = (amount: number) => new Intl.NumberFormat("ko-KR").format(Math.round(amount)) + "원";
const dateLabel = (date: string) => new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short" }).format(new Date(`${date}T00:00:00`));
const shortDate = (date: string) => new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00`));
const monthKey = (date: string) => date.slice(0, 7);
const todayISO = () => new Date().toISOString().slice(0, 10);
const monthISO = () => todayISO().slice(0, 7);
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function readData(): AppData {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved) return JSON.parse(saved) as AppData;
  } catch {
    // A corrupted demo cache is safely replaced with a fresh local demo dataset.
  }
  return createInitialData();
}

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
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    camera: <><path d="M14 4h-4L8 7H4v13h16V7h-4z" /><circle cx="12" cy="13" r="3.5" /></>,
    upload: <><path d="M12 16V4m-5 5 5-5 5 5" /><path d="M4 16v4h16v-4" /></>,
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8zM5 2l.7 2.3L8 5l-2.3.7L5 8l-.7-2.3L2 5l2.3-.7z" /></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M16 15h.01" /></>,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3" /></>,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.8 2.8 0 0 0-4-4L4 15z" /></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 17v4h16v-4" /></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11" /><path d="m9 12 2 2 4-4" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function Avatar({ member, size = "md" }: { member?: Member; size?: "sm" | "md" | "lg" }) {
  const initials = member?.name.slice(0, 1) ?? "모";
  return <span className={`avatar avatar-${size}`} style={{ backgroundColor: member?.color ?? "#6374e8" }}>{initials}</span>;
}

function App() {
  const [data, setData] = useState<AppData>(() => ({ ...readData(), session: false }));
  const [authMode, setAuthMode] = useState<AuthMode>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authAction, setAuthAction] = useState<AuthAction>("login");
  const [authForm, setAuthForm] = useState({ username: "", displayName: "", password: "", confirmPassword: "" });
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [syncStatus, setSyncStatus] = useState("동기화됨");
  const [cloudConflict, setCloudConflict] = useState(false);
  const [page, setPage] = useState<Page>("home");
  const [month, setMonth] = useState(monthISO());
  const [query, setQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("전체");
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<"group" | "expense" | "member" | "join" | "profile" | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [receiptFile, setReceiptFile] = useState<string | undefined>();
  const [receiptName, setReceiptName] = useState("");
  const [scanState, setScanState] = useState<"idle" | "scanning" | "done">("idle");
  const [receiptItems, setReceiptItems] = useState<ReceiptItem[]>([]);
  const [receiptForm, setReceiptForm] = useState({ date: todayISO(), merchant: "", category: "식비" as Category, memo: "" });
  const [budgetValue, setBudgetValue] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [memberForm, setMemberForm] = useState({ name: "", role: "member" as Role });
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const cloudRevisionRef = useRef(0);
  const authGenerationRef = useRef(0);
  const skipCloudSaveRef = useRef(false);
  const cloudConflictRef = useRef(false);
  const cloudSaveQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (authMode === "demo") {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    }
  }, [authMode, data]);
  useEffect(() => {
    let active = true;
    getCurrentSession()
      .then((result) => {
        if (!active) return;
        cloudRevisionRef.current = result.revision;
        skipCloudSaveRef.current = true;
        setData({ ...result.data, session: true });
        setAuthMode("cloud");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (!(error instanceof ApiError && error.status === 401)) {
          setAuthError(error instanceof Error ? error.message : "서버에 연결하지 못했습니다.");
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (authMode !== "cloud" || cloudConflictRef.current) return;
    if (skipCloudSaveRef.current) {
      skipCloudSaveRef.current = false;
      return;
    }

    const generation = authGenerationRef.current;
    const snapshot = { ...data, session: true };
    const timer = window.setTimeout(() => {
      setSyncStatus("저장 중");
      cloudSaveQueueRef.current = cloudSaveQueueRef.current
        .then(async () => {
          if (generation !== authGenerationRef.current) return;
          const result = await saveAccountData(snapshot, cloudRevisionRef.current);
          if (generation !== authGenerationRef.current) return;
          cloudRevisionRef.current = result.revision;
          setSyncStatus("동기화됨");
        })
        .catch((error: unknown) => {
          if (generation !== authGenerationRef.current) return;
          if (error instanceof ApiError && error.status === 409) {
            cloudConflictRef.current = true;
            setCloudConflict(true);
            setSyncStatus("충돌");
          } else {
            setSyncStatus("저장 실패");
          }
          setToast(error instanceof Error ? error.message : "가계부 데이터를 저장하지 못했습니다.");
        });
    }, 500);

    return () => window.clearTimeout(timer);
  }, [authMode, data]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeLedger = data.ledgers.find((ledger) => ledger.id === data.activeLedgerId) ?? data.ledgers[0];
  const activeMember = data.members.find((member) => member.id === data.activeMemberId) ?? data.members[0];
  const role = activeLedger.kind === "group" ? activeLedger.roles?.[activeMember.id] ?? activeMember?.role : "owner";
  const editable = canEdit(role, activeLedger.kind);
  const ledgerMembers = activeLedger.kind === "group"
    ? data.members.filter((member) => activeLedger.memberIds.includes(member.id))
    : [activeMember];
  const memberRole = (member: Member) => activeLedger.roles?.[member.id] ?? member.role;
  const ledgerExpenses = data.expenses.filter((expense) =>
    expense.ledgerId === activeLedger.id &&
    (activeLedger.kind === "group" || expense.memberId === activeMember.id),
  );
  const monthExpenses = ledgerExpenses.filter((expense) => monthKey(expense.date) === month);
  const monthTotal = monthExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const [selectedYear, selectedMonth] = month.split("-").map(Number);
  const lastMonthDate = new Date(selectedYear, selectedMonth - 2, 15);
  const lastMonthKey = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, "0")}`;
  const lastMonthTotal = ledgerExpenses.filter((expense) => monthKey(expense.date) === lastMonthKey).reduce((sum, expense) => sum + expense.amount, 0);
  const budget = activeLedger.budget;
  const remaining = budget - monthTotal;
  const monthLabel = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long" }).format(new Date(`${month}-01T00:00:00`));
  const sortedExpenses = [...monthExpenses].sort((a, b) => b.date.localeCompare(a.date));
  const filteredExpenses = sortedExpenses.filter((expense) =>
    (filterCategory === "전체" || expense.category === filterCategory) &&
    `${expense.merchant} ${expense.memo}`.toLowerCase().includes(query.toLowerCase()),
  );
  const categoryTotals = CATEGORIES.map((category) => ({
    category,
    amount: monthExpenses.filter((expense) => expense.category === category).reduce((sum, expense) => sum + expense.amount, 0),
  })).filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount);
  const dailyTotal = ledgerExpenses.filter((expense) => expense.date === todayISO()).reduce((sum, expense) => sum + expense.amount, 0);
  const monthChange = lastMonthTotal ? Math.round(((monthTotal - lastMonthTotal) / lastMonthTotal) * 100) : 0;

  const updateData = (updater: (current: AppData) => AppData) => setData((current) => updater(current));
  const changeLedger = (id: string) => {
    const target = data.ledgers.find((ledger) => ledger.id === id);
    if (target?.kind === "personal" && !target.memberIds.includes(activeMember.id)) {
      setToast("이 개인 장부는 소유자만 볼 수 있어요.");
      return;
    }
    updateData((current) => ({ ...current, activeLedgerId: id }));
    setPage("home");
  };
  const startDemo = () => {
    authGenerationRef.current += 1;
    setAuthMode("demo");
    updateData((current) => ({ ...current, session: true, activeLedgerId: "personal", activeMemberId: "minji" }));
    setToast("민지님, 환영해요! 데모 장부를 준비했어요.");
  };
  const logout = async () => {
    if (authMode === "cloud") {
      const generation = ++authGenerationRef.current;
      try {
        await cloudSaveQueueRef.current;
        if (!cloudConflictRef.current) {
          const saved = await saveAccountData({ ...data, session: true }, cloudRevisionRef.current);
          cloudRevisionRef.current = saved.revision;
        }
        if (generation !== authGenerationRef.current) return;
        await logoutAccount();
      } catch (error) {
        setToast(error instanceof Error ? error.message : "로그아웃하지 못했습니다.");
        return;
      }
    } else {
      authGenerationRef.current += 1;
    }
    updateData((current) => ({ ...current, session: false }));
    setAuthMode(null);
    setPage("home");
  };
  const submitAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      if (authAction === "register" && authForm.password !== authForm.confirmPassword) {
        setAuthError("비밀번호가 서로 다릅니다.");
        return;
      }
      const result = authAction === "register"
        ? await registerAccount(authForm.username, authForm.displayName, authForm.password)
        : await loginAccount(authForm.username, authForm.password);
      cloudRevisionRef.current = result.revision;
      cloudConflictRef.current = false;
      setCloudConflict(false);
      setSyncStatus("동기화됨");
      skipCloudSaveRef.current = true;
      authGenerationRef.current += 1;
      setData({ ...result.data, session: true });
      setAuthMode("cloud");
      setAuthForm((current) => ({ ...current, password: "", confirmPassword: "" }));
      setPage("home");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "계정 요청을 처리하지 못했습니다.");
    } finally {
      setAuthBusy(false);
    }
  };
  const reloadCloudData = async () => {
    if (!window.confirm("이 기기의 저장되지 않은 변경은 버리고 서버의 최신 데이터를 불러올까요?")) return;
    try {
      const latest = await loadAccountData();
      cloudRevisionRef.current = latest.revision;
      cloudConflictRef.current = false;
      setCloudConflict(false);
      skipCloudSaveRef.current = true;
      setData({ ...latest.data, session: true });
      setSyncStatus("동기화됨");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "최신 데이터를 불러오지 못했습니다.");
    }
  };
  const saveProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("displayName") ?? "").trim();
    if (!name || name.length > 40) return;
    updateData((current) => ({
      ...current,
      members: current.members.map((member) => member.id === activeMember.id ? { ...member, name } : member),
    }));
    setModal(null);
    setToast("표시 이름을 변경했어요.");
  };
  const switchPage = (next: Page) => {
    setPage(next);
    setMenuOpen(false);
  };

  const compressImage = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("이미지를 읽지 못했습니다."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("이미지 파일을 확인해 주세요."));
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.76));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

  const onReceiptFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setToast("이미지 파일만 업로드할 수 있어요.");
      return;
    }
    if (!editable) {
      setToast("현재 역할은 공동 장부를 열람만 할 수 있어요.");
      return;
    }
    setReceiptName(file.name);
    setScanState("scanning");
    setPage("receipt");
    setReceiptItems([]);
    setReceiptForm({ date: todayISO(), merchant: "", category: "식비", memo: "" });
    try {
      setReceiptFile(await compressImage(file));
      window.setTimeout(() => {
        setReceiptForm({ date: todayISO(), merchant: "동네 식탁", category: "식비", memo: "영수증에서 추출한 항목" });
        setReceiptItems([
          { id: uid(), name: "오늘의 정식", quantity: 2, price: 11500 },
          { id: uid(), name: "음료", quantity: 1, price: 3000 },
        ]);
        setScanState("done");
      }, 950);
    } catch {
      setScanState("idle");
      setToast("이미지를 불러오지 못했어요. 다른 파일을 선택해 주세요.");
    }
    event.target.value = "";
  };

  const receiptTotal = receiptItems.reduce((sum, item) => sum + item.quantity * item.price, 0);
  const saveReceipt = (event: FormEvent) => {
    event.preventDefault();
    if (!editable) return;
    const expense: Expense = {
      id: uid(),
      ledgerId: activeLedger.id,
      date: receiptForm.date,
      merchant: receiptForm.merchant.trim() || "직접 입력 지출",
      category: receiptForm.category,
      amount: receiptTotal || Number((document.getElementById("receipt-amount") as HTMLInputElement | null)?.value) || 0,
      memo: receiptForm.memo,
      memberId: activeMember.id,
      verified: activeLedger.kind === "personal" || role === "owner" || role === "accountant",
      receiptData: receiptFile,
      items: receiptItems,
    };
    if (expense.amount <= 0) {
      setToast("지출 금액을 입력해 주세요.");
      return;
    }
    updateData((current) => ({ ...current, expenses: [expense, ...current.expenses] }));
    setReceiptFile(undefined);
    setReceiptName("");
    setScanState("idle");
    setReceiptItems([]);
    setPage("expenses");
    setToast("지출 내역을 저장했어요.");
  };

  const saveExpense = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editable) return;
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    const merchant = String(form.get("merchant") || "").trim();
    if (!amount || !merchant) return;
    const expense: Expense = {
      id: editingExpense?.id ?? uid(),
      ledgerId: activeLedger.id,
      date: String(form.get("date") || todayISO()),
      merchant,
      category: String(form.get("category") || "기타") as Category,
      amount,
      memo: String(form.get("memo") || ""),
      memberId: editingExpense?.memberId ?? activeMember.id,
      verified: editingExpense?.verified ?? activeLedger.kind === "personal",
      receiptData: editingExpense?.receiptData,
    };
    updateData((current) => ({
      ...current,
      expenses: editingExpense
        ? current.expenses.map((item) => item.id === expense.id ? expense : item)
        : [expense, ...current.expenses],
    }));
    setModal(null);
    setEditingExpense(null);
    setToast(editingExpense ? "내역을 수정했어요." : "지출을 추가했어요.");
  };

  const removeExpense = (expense: Expense) => {
    if (!editable || (activeLedger.kind === "group" && role !== "owner" && expense.memberId !== activeMember.id)) {
      setToast("이 내역을 삭제할 권한이 없어요.");
      return;
    }
    if (!window.confirm(`${expense.merchant} ${money(expense.amount)} 내역을 삭제할까요?`)) return;
    updateData((current) => ({ ...current, expenses: current.expenses.filter((item) => item.id !== expense.id) }));
    setToast("내역을 삭제했어요.");
  };

  const setVerified = (expense: Expense) => {
    if (role !== "owner" && role !== "accountant" && role !== "vice-accountant") return;
    updateData((current) => ({ ...current, expenses: current.expenses.map((item) => item.id === expense.id ? { ...item, verified: !item.verified } : item) }));
  };

  const setBudget = (event: FormEvent) => {
    event.preventDefault();
    const value = Number(budgetValue);
    if (!value) return;
    updateData((current) => ({ ...current, ledgers: current.ledgers.map((ledger) => ledger.id === activeLedger.id ? { ...ledger, budget: value } : ledger) }));
    setBudgetValue("");
    setToast("이번 달 예산을 업데이트했어요.");
  };

  const createGroup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("groupName") || "").trim();
    if (!name) return;
    const id = uid();
    const group: Ledger = {
      id,
      name,
      kind: "group",
      inviteCode: `MOA${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      memberIds: [activeMember.id],
      roles: { [activeMember.id]: "owner" },
      budget: 300000,
    };
    updateData((current) => ({
      ...current,
      ledgers: [...current.ledgers, group],
      activeLedgerId: id,
    }));
    setModal(null);
    setPage("members");
    setToast("새 공동 장부를 만들었어요.");
  };

  const joinGroup = (event: FormEvent) => {
    event.preventDefault();
    const target = data.ledgers.find((ledger) => ledger.kind === "group" && ledger.inviteCode?.toLowerCase() === joinCode.trim().toLowerCase());
    if (!target) {
      setToast("초대 코드를 찾지 못했어요. 데모 코드는 MOA2026이에요.");
      return;
    }
    if (target.memberIds.includes(activeMember.id)) {
      setToast("이미 참여 중인 장부예요.");
      setModal(null);
      return;
    }
    if (target.memberIds.length >= 10) {
      setToast("공동 장부는 최대 10명까지 참여할 수 있어요.");
      return;
    }
    updateData((current) => ({
      ...current,
      members: current.members.some((member) => member.id === activeMember.id) ? current.members : [...current.members, { ...activeMember, role: "member" }],
      ledgers: current.ledgers.map((ledger) => ledger.id === target.id ? {
        ...ledger,
        memberIds: [...ledger.memberIds, activeMember.id],
        roles: { ...ledger.roles, [activeMember.id]: "member" },
      } : ledger),
      activeLedgerId: target.id,
    }));
    setModal(null);
    setPage("home");
    setToast(`${target.name}에 참여했어요.`);
  };

  const addMember = (event: FormEvent) => {
    event.preventDefault();
    if (activeLedger.kind !== "group" || role !== "owner" || ledgerMembers.length >= 10) return;
    const member: Member = { id: uid(), name: memberForm.name.trim(), role: memberForm.role, color: ["#6575e8", "#de9c4a", "#d77889", "#44a58d", "#9271d1"][ledgerMembers.length % 5] };
    if (!member.name) return;
    updateData((current) => ({
      ...current,
      members: [...current.members, member],
      ledgers: current.ledgers.map((ledger) => ledger.id === activeLedger.id ? {
        ...ledger,
        memberIds: [...ledger.memberIds, member.id],
        roles: { ...ledger.roles, [member.id]: member.role },
      } : ledger),
    }));
    setMemberForm({ name: "", role: "member" });
    setModal(null);
    setToast(`${member.name}님을 장부에 추가했어요.`);
  };

  const updateRole = (memberId: string, nextRole: Role) => {
    if (role !== "owner" || memberId === activeMember.id) return;
    updateData((current) => ({
      ...current,
      ledgers: current.ledgers.map((ledger) => ledger.id === activeLedger.id
        ? { ...ledger, roles: { ...ledger.roles, [memberId]: nextRole } }
        : ledger),
    }));
    setToast("멤버 권한을 변경했어요.");
  };

  const copyInvite = async () => {
    if (!activeLedger.inviteCode) return;
    try {
      await navigator.clipboard.writeText(activeLedger.inviteCode);
      setToast("초대 코드를 복사했어요.");
    } catch {
      setToast(`초대 코드: ${activeLedger.inviteCode}`);
    }
  };

  const exportCsv = () => {
    const rows = [["날짜", "상호명", "카테고리", "금액", "메모", "등록자"], ...filteredExpenses.map((expense) => [
      expense.date, expense.merchant, expense.category, String(expense.amount), expense.memo, data.members.find((member) => member.id === expense.memberId)?.name ?? "",
    ])];
    const csv = "\uFEFF" + rows.map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${activeLedger.name}-${month}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    setToast("CSV 파일을 내려받았어요.");
  };

  const settlement = useMemo(() => {
    const contributions = ledgerMembers.map((member) => ({
      member,
      amount: monthExpenses.filter((expense) => expense.memberId === member.id).reduce((sum, expense) => sum + expense.amount, 0),
    }));
    const share = ledgerMembers.length ? Math.floor(monthTotal / ledgerMembers.length) : 0;
    const debtors = contributions.map((item) => ({ ...item, balance: share - item.amount })).filter((item) => item.balance > 0).sort((a, b) => b.balance - a.balance);
    const creditors = contributions.map((item) => ({ ...item, balance: item.amount - share })).filter((item) => item.balance > 0).sort((a, b) => b.balance - a.balance);
    const transfers: { from: string; to: string; amount: number }[] = [];
    let d = 0;
    let c = 0;
    while (d < debtors.length && c < creditors.length) {
      const amount = Math.min(debtors[d].balance, creditors[c].balance);
      if (amount > 0) transfers.push({ from: debtors[d].member.name, to: creditors[c].member.name, amount });
      debtors[d].balance -= amount;
      creditors[c].balance -= amount;
      if (!debtors[d].balance) d += 1;
      if (!creditors[c].balance) c += 1;
    }
    return { contributions, share, transfers };
  }, [ledgerMembers, monthExpenses, monthTotal]);

  const addReceiptItem = () => setReceiptItems((items) => [...items, { id: uid(), name: "", quantity: 1, price: 0 }]);
  const updateReceiptItem = (id: string, field: keyof ReceiptItem, value: string) =>
    setReceiptItems((items) => items.map((item) => item.id === id ? { ...item, [field]: field === "name" ? value : Number(value) } : item));

  const navItems: { id: Page; label: string; icon: IconName }[] = [
    { id: "home", label: "홈", icon: "home" },
    { id: "expenses", label: "지출 내역", icon: "list" },
    { id: "receipt", label: "영수증 등록", icon: "receipt" },
    { id: "budget", label: "예산 관리", icon: "chart" },
    { id: "settlement", label: "정산", icon: "wallet" },
    { id: "members", label: "멤버 관리", icon: "users" },
  ];

  if (authLoading) {
    return <div className="auth-page"><div className="auth-card auth-loading">계정 연결을 확인하고 있어요…</div></div>;
  }

  if (!data.session) {
    return (
      <div className="auth-page">
        <div className="auth-scenery"><span className="float-shape shape-one" /><span className="float-shape shape-two" /><span className="float-shape shape-three" /></div>
        <div className="auth-card">
          <div className="brand-lockup"><span className="brand-mark">모</span><span>모아</span></div>
          <div className="auth-hero">
            <span className="eyebrow"><Icon name="sparkles" size={15} /> 나를 위한 작은 금융 습관</span>
            <h1>돈의 흐름을 모아<br /><span>더 가벼운 일상으로.</span></h1>
            <p>영수증 한 장부터 함께하는 모임 정산까지.<br />매일의 소비를 쉽게 기록하고 한눈에 살펴보세요.</p>
          </div>
          <div className="auth-preview">
            <div className="preview-card-heading"><span>이번 달 지출</span><span className="preview-status"><i /> 잘 관리 중</span></div>
            <strong>₩ 824,500</strong>
            <div className="preview-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
            <div className="preview-card-foot"><span>지난달보다 <b>12% 절약</b></span><span>6월 리포트 <Icon name="arrow" size={14} /></span></div>
          </div>
          <form className="auth-form" onSubmit={submitAccount}>
            {authAction === "register" && <label className="field"><span>표시 이름</span><input value={authForm.displayName} onChange={(event) => setAuthForm({ ...authForm, displayName: event.target.value })} maxLength={40} autoComplete="name" required /></label>}
            <label className="field"><span>사용자명</span><input value={authForm.username} onChange={(event) => setAuthForm({ ...authForm, username: event.target.value })} minLength={3} maxLength={32} autoComplete="username" required /></label>
            <label className="field"><span>비밀번호</span><input type="password" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} minLength={authAction === "register" ? 10 : 1} maxLength={128} autoComplete={authAction === "register" ? "new-password" : "current-password"} required /></label>
            {authAction === "register" && <label className="field"><span>비밀번호 확인</span><input type="password" value={authForm.confirmPassword} onChange={(event) => setAuthForm({ ...authForm, confirmPassword: event.target.value })} minLength={10} maxLength={128} autoComplete="new-password" required /></label>}
            {authError && <p className="auth-error" role="alert">{authError}</p>}
            {authAction === "register" && <p className="auth-recovery-note">비밀번호 찾기 기능이 없습니다. 분실하면 계정을 복구할 수 없어요.</p>}
            <button className="button button-primary auth-start" type="submit" disabled={authBusy}>{authBusy ? "처리 중…" : authAction === "register" ? "계정 만들기" : "로그인"} <Icon name="arrow" size={18} /></button>
          </form>
          <div className="auth-bottom"><span>{authAction === "register" ? "이미 계정이 있으신가요?" : "처음 사용하시나요?"}<button onClick={() => { setAuthAction(authAction === "register" ? "login" : "register"); setAuthError(""); }}>{authAction === "register" ? "로그인" : "계정 만들기"}</button></span></div>
          <button className="button button-secondary auth-demo-button" onClick={startDemo}>데모로 시작하기</button>
        </div>
        <aside className="auth-side-copy"><span>MOA MONEY JOURNAL</span><p>기록은 가볍게,<br />마음은 든든하게.</p><div className="side-copy-line" /></aside>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <button className="brand-lockup brand-button" onClick={() => switchPage("home")}>        <span className="brand-mark">모</span><span>모아<small>AI 가계부</small></span></button>
        <div className="sidebar-ledger-label">내 장부</div>
        <div className="ledger-select-wrap">
          <span className={`ledger-symbol ${activeLedger.kind}`}><Icon name={activeLedger.kind === "group" ? "users" : "wallet"} size={17} /></span>
          <select aria-label="장부 선택" value={activeLedger.id} onChange={(event) => changeLedger(event.target.value)}>
            {data.ledgers.map((ledger) => <option value={ledger.id} key={ledger.id}>{ledger.name}</option>)}
          </select>
          <span className="select-chevron"><Icon name="chevron" size={14} /></span>
        </div>
        <nav className="side-nav" aria-label="주 메뉴">
          {navItems.map((item) => <button key={item.id} className={`nav-link ${page === item.id ? "active" : ""}`} onClick={() => switchPage(item.id)}>
            <Icon name={item.icon} size={19} /><span>{item.label}</span>{item.id === "receipt" && <span className="nav-new">NEW</span>}
          </button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="upgrade-card"><span className="upgrade-icon"><Icon name="sparkles" size={18} /></span><strong>영수증 하나로<br />기록을 시작해요</strong><p>이미지에서 내용을 읽고<br />자동으로 분류해 드려요.</p><button onClick={() => switchPage("receipt")}>영수증 등록 <Icon name="arrow" size={14} /></button></div>
          <button className="nav-link" onClick={() => setModal("group")}><Icon name="plus" size={19} /><span>새 장부 만들기</span></button>
          <button className="profile-card" onClick={() => setModal("profile")}>
            <Avatar member={activeMember} /><span className="profile-text"><strong>{activeMember.name}</strong><small>{activeLedger.kind === "group" ? ROLE_LABELS[memberRole(activeMember)] : "개인 장부"}</small></span><Icon name="more" size={18} />
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="메뉴 열기" onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} /></button>
          <div className="breadcrumb"><span>내 공간</span><Icon name="chevron" size={14} /><strong>{navItems.find((item) => item.id === page)?.label}</strong></div>
          <div className="topbar-actions">
            {activeLedger.kind === "group" && <button className="top-invite" onClick={copyInvite}><Icon name="users" size={16} /> 초대 코드 <b>{activeLedger.inviteCode}</b><Icon name="copy" size={14} /></button>}
            <button className="icon-button notification-button" aria-label="알림" onClick={() => setToast("새로운 알림이 없어요.")}><Icon name="bell" size={19} /><i /></button>
            <button className="top-profile" onClick={() => setModal("profile")}><Avatar member={activeMember} size="sm" /><span>{activeMember.name}</span><Icon name="chevron" size={14} /></button>
            <button className="icon-button logout-button" title="데모 종료" onClick={logout}><Icon name="logout" size={18} /></button>
          </div>
        </header>

        <main className="page-content">
          {page === "home" && <section>
            <div className="page-heading heading-with-controls">
              <div><span className="eyebrow"><span className="eyebrow-dot" /> {activeLedger.kind === "group" ? "함께 관리하는 장부" : "나의 소비 리포트"}</span><h1>안녕하세요, {activeMember.name.slice(1)}님 <span className="wave">✦</span></h1><p>{monthLabel} 소비 현황을 확인해 보세요.</p></div>
              <div className="heading-actions"><button className="button button-secondary" onClick={() => { setBudgetValue(String(activeLedger.budget)); switchPage("budget"); }}><Icon name="chart" size={17} /> 예산 보기</button><button className="button button-primary" onClick={() => switchPage("receipt")} disabled={!editable}><Icon name="plus" size={18} /> 지출 기록</button></div>
            </div>
            <div className="overview-grid">
              <div className="overview-main">
                <article className="hero-card">
                  <div className="hero-glow" />
                  <div className="hero-top"><span className="hero-label"><span className="hero-label-icon"><Icon name="wallet" size={15} /></span> 이번 달 총 지출</span><span className="hero-period"><Icon name="calendar" size={14} /> {monthLabel}</span></div>
                  <div className="hero-total">{money(monthTotal)}<span className="hero-change">{monthChange > 0 ? "↑" : "↓"} {Math.abs(monthChange)}% <small>전월 대비</small></span></div>
                  <div className="hero-bottom">
                    <div className="hero-budget"><div className="hero-budget-text"><span>예산 사용</span><b>{budget ? Math.min(100, Math.round(monthTotal / budget * 100)) : 0}%</b></div><div className="progress-track"><span style={{ width: `${Math.min(100, budget ? monthTotal / budget * 100 : 0)}%` }} /></div><div className="hero-budget-text hero-budget-foot"><span>남은 예산 <b>{money(Math.max(0, remaining))}</b></span><span>목표 {money(budget)}</span></div></div>
                    <div className="hero-today"><span>오늘 지출</span><strong>{money(dailyTotal)}</strong><small>{monthExpenses.filter((expense) => expense.date === todayISO()).length}건 기록</small></div>
                  </div>
                </article>
                <div className="section-title-row"><div><h2>최근 지출</h2><p>이번 달의 기록을 모아봤어요</p></div><button className="text-button" onClick={() => switchPage("expenses")}>전체 보기 <Icon name="arrow" size={15} /></button></div>
                <ExpenseList expenses={sortedExpenses.slice(0, 4)} members={data.members} canManage={editable} canVerify={role !== "member"} onEdit={(expense) => { setEditingExpense(expense); setModal("expense"); }} onDelete={removeExpense} onVerify={setVerified} />
              </div>
              <div className="overview-aside">
                <article className="panel category-panel">
                  <div className="panel-heading"><div><h2>카테고리별 지출</h2><p>{monthLabel} 기준</p></div><button className="icon-button subtle" onClick={() => switchPage("budget")} aria-label="예산 더 보기"><Icon name="more" size={18} /></button></div>
                  {categoryTotals.length ? <><div className="donut-wrap"><div className="donut" style={{ background: `conic-gradient(${categoryTotals.map((item, index) => {
                    const start = categoryTotals.slice(0, index).reduce((sum, category) => sum + category.amount, 0) / monthTotal * 100;
                    const end = start + item.amount / monthTotal * 100;
                    return `${CATEGORY_COLORS[item.category]} ${start}% ${end}%`;
                  }).join(", ")})` }}><div><strong>{categoryTotals.length}</strong><span>카테고리</span></div></div><div className="donut-legend">
                    {categoryTotals.slice(0, 4).map((item) => <div className="legend-row" key={item.category}><i style={{ background: CATEGORY_COLORS[item.category] }} /><span>{item.category}</span><b>{Math.round(item.amount / Math.max(monthTotal, 1) * 100)}%</b></div>)}
                  </div></div><div className="category-total-row"><span>가장 많이 쓴 곳</span><b>{categoryTotals[0].category} · {money(categoryTotals[0].amount)}</b></div></> : <EmptyState title="아직 기록이 없어요" detail="첫 지출을 기록하면 소비 분석을 볼 수 있어요." />}
                </article>
                <article className="panel insight-panel"><div className="insight-icon"><Icon name="sparkles" size={19} /></div><span className="insight-kicker">MOA INSIGHT</span><h3>{monthTotal ? `${categoryTotals[0]?.category ?? "소비"}가 이번 달의 가장 큰 지출이에요` : "나만의 소비 흐름을 발견해 보세요"}</h3><p>{monthTotal ? `총 ${money(monthTotal)} 중 ${categoryTotals[0]?.category ?? "기타"}에 ${money(categoryTotals[0]?.amount ?? 0)}을(를) 사용했어요. 기록을 이어가면 더 정확한 리포트를 확인할 수 있어요.` : "지출을 기록하면 카테고리별 소비와 절약 인사이트를 보여드려요."}</p><button onClick={() => switchPage("budget")}>월간 리포트 보기 <Icon name="arrow" size={14} /></button></article>
                {activeLedger.kind === "group" && <article className="panel mini-settlement"><div className="panel-heading"><div><h2>함께 정산하기</h2><p>{ledgerMembers.length}명이 함께 쓰고 있어요</p></div><span className="mini-avatar-stack">{ledgerMembers.slice(0, 3).map((member) => <Avatar key={member.id} member={member} size="sm" />)}</span></div><div className="mini-settlement-bottom"><div><span>1인당 부담</span><b>{money(settlement.share)}</b></div><button className="round-arrow" aria-label="정산 보기" onClick={() => switchPage("settlement")}><Icon name="arrow" size={17} /></button></div></article>}
              </div>
            </div>
          </section>}

          {page === "expenses" && <section>
            <div className="page-heading heading-with-controls"><div><span className="eyebrow"><span className="eyebrow-dot" /> 기록 모아보기</span><h1>지출 내역</h1><p>내 소비를 빠짐없이 기록하고 살펴보세요.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={exportCsv}><Icon name="download" size={17} /> CSV 내보내기</button><button className="button button-primary" onClick={() => switchPage("receipt")} disabled={!editable}><Icon name="plus" size={18} /> 지출 기록</button></div></div>
            <div className="filter-toolbar">
              <label className="search-field"><Icon name="search" size={17} /><input placeholder="상호명이나 메모 검색" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label>
              <div className="toolbar-right"><label className="select-field"><Icon name="calendar" size={16} /><input type="month" value={month} onChange={(event) => setMonth(event.target.value || monthISO())} /></label><select className="category-select" value={filterCategory} onChange={(event) => setFilterCategory(event.target.value)}><option>전체</option>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></div>
            </div>
            {activeLedger.kind === "group" && <div className="audit-banner"><span className="audit-icon"><Icon name="shield" size={18} /></span><div><strong>공동 장부 검수 현황</strong><span>{monthExpenses.filter((expense) => expense.verified).length}/{monthExpenses.length}건 확인 완료</span></div><div className="audit-progress"><i style={{ width: `${monthExpenses.length ? monthExpenses.filter((expense) => expense.verified).length / monthExpenses.length * 100 : 0}%` }} /></div></div>}
            <ExpenseList expenses={filteredExpenses} members={data.members} canManage={editable} canVerify={role !== "member"} onEdit={(expense) => { setEditingExpense(expense); setModal("expense"); }} onDelete={removeExpense} onVerify={setVerified} showDate />
          </section>}

          {page === "receipt" && <section>
            <div className="page-heading"><span className="eyebrow"><span className="eyebrow-dot" /> SMART RECEIPT</span><h1>영수증으로 간편 기록</h1><p>영수증 사진을 올리면 항목을 읽고 자동으로 분류해 드려요.</p></div>
            {!editable ? <div className="permission-note"><Icon name="lock" size={19} /><div><strong>열람 전용 모드</strong><span>공동 장부에서 영수증 등록은 부장, 회계, 부회계만 할 수 있어요. 다른 장부를 선택하거나 역할을 확인해 주세요.</span></div></div> : <div className="receipt-layout">
              <div className="receipt-left">
                <div className={`upload-card ${receiptFile ? "has-receipt" : ""}`}>
                  <div className="upload-card-head"><span className="upload-icon"><Icon name="camera" size={20} /></span><div><strong>영수증 사진 추가</strong><span>JPG, PNG · 이미지 파일만 가능</span></div><span className="local-badge"><i /> 기기에서 처리</span></div>
                  {receiptFile ? <div className="receipt-preview"><img src={receiptFile} alt="업로드한 영수증 미리보기" /><div className="receipt-preview-caption"><span><Icon name="image" size={15} /> {receiptName || "receipt.jpg"}</span><button onClick={() => { setReceiptFile(undefined); setScanState("idle"); setReceiptItems([]); }}>사진 변경</button></div></div> :
                    <button className="drop-zone" onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) onReceiptFile({ target: { files: [file], value: "" } } as unknown as ChangeEvent<HTMLInputElement>); }}>
                      <span className="drop-icon"><Icon name="upload" size={21} /></span><strong>사진을 여기에 끌어놓거나</strong><span>파일 찾아보기</span><small>카메라로 촬영하거나 앨범에서 선택하세요</small>
                    </button>}
                  <div className="upload-actions"><button className="button button-secondary" onClick={() => cameraInput.current?.click()}><Icon name="camera" size={17} /> 사진 촬영</button><button className="button button-secondary" onClick={() => fileInput.current?.click()}><Icon name="image" size={17} /> 앨범에서 선택</button></div>
                  <input ref={fileInput} className="visually-hidden" type="file" accept="image/*" onChange={onReceiptFile} />
                  <input ref={cameraInput} className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={onReceiptFile} />
                  <div className="privacy-hint"><Icon name="lock" size={14} /> 이미지는 외부 서버로 전송되지 않아요.</div>
                </div>
                <div className="ocr-info"><span className="ocr-spark"><Icon name="sparkles" size={17} /></span><div><strong>로컬 데모 인식</strong><p>실제 OCR API 대신 샘플 분석 결과를 보여드려요. 인식된 상호명, 품목, 금액은 저장 전에 직접 수정할 수 있습니다.</p></div></div>
              </div>
              <form className="receipt-form panel" onSubmit={saveReceipt}>
                <div className="form-heading"><div><h2>추출 결과 확인</h2><p>{scanState === "done" ? "아래 내용을 확인하고 필요한 부분을 수정해 주세요." : "영수증 사진 없이 직접 입력해도 괜찮아요."}</p></div>{scanState === "done" && <span className="confidence"><Icon name="sparkles" size={13} /> 모의 분류 · 92%</span>}</div>
                {scanState === "scanning" && <div className="scanning"><span className="spinner" /><strong>영수증을 살펴보고 있어요</strong><small>날짜, 상호명, 금액을 읽는 중...</small></div>}
                <div className="form-grid">
                  <label className="field"><span>결제 날짜</span><input type="date" value={receiptForm.date} onChange={(event) => setReceiptForm({ ...receiptForm, date: event.target.value })} required /></label>
                  <label className="field"><span>카테고리</span><select value={receiptForm.category} onChange={(event) => setReceiptForm({ ...receiptForm, category: event.target.value as Category })}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
                </div>
                <label className="field"><span>상호명</span><input value={receiptForm.merchant} onChange={(event) => setReceiptForm({ ...receiptForm, merchant: event.target.value })} placeholder="예: 동네 식탁" /></label>
                <div className="item-editor">
                  <div className="item-editor-heading"><div><strong>품목 내역</strong><small>각 항목을 눌러 수정할 수 있어요</small></div><button type="button" className="small-add" onClick={addReceiptItem}><Icon name="plus" size={14} /> 항목 추가</button></div>
                  {receiptItems.length ? <div className="item-table"><div className="item-table-head"><span>품목명</span><span>수량</span><span>금액</span><span /></div>
                    {receiptItems.map((item) => <div className="item-table-row" key={item.id}><input aria-label="품목명" value={item.name} placeholder="품목명" onChange={(event) => updateReceiptItem(item.id, "name", event.target.value)} /><input aria-label="수량" type="number" min="1" value={item.quantity} onChange={(event) => updateReceiptItem(item.id, "quantity", event.target.value)} /><input aria-label="금액" type="number" min="0" value={item.price} onChange={(event) => updateReceiptItem(item.id, "price", event.target.value)} /><button type="button" className="remove-item" aria-label="항목 삭제" onClick={() => setReceiptItems((items) => items.filter((row) => row.id !== item.id))}><Icon name="trash" size={15} /></button></div>)}
                  </div> : <div className="empty-items">영수증을 업로드하거나 항목을 추가해 주세요.</div>}
                  <div className="receipt-sum"><span>결제 금액 합계</span><strong>{money(receiptTotal)}</strong></div>
                </div>
                {!receiptItems.length && <label className="field"><span>결제 금액</span><input id="receipt-amount" type="number" min="1" placeholder="0" /></label>}
                <label className="field"><span>메모 <small>선택 입력</small></span><input value={receiptForm.memo} onChange={(event) => setReceiptForm({ ...receiptForm, memo: event.target.value })} placeholder="간단한 메모를 남겨보세요" /></label>
                <div className="form-foot"><span>저장 후 지출 내역에 반영돼요.</span><button className="button button-primary" type="submit" disabled={scanState === "scanning"}><Icon name="check" size={17} /> 지출 저장하기</button></div>
              </form>
            </div>}
          </section>}

          {page === "budget" && <section>
            <div className="page-heading heading-with-controls"><div><span className="eyebrow"><span className="eyebrow-dot" /> SMART BUDGET</span><h1>예산과 소비 리포트</h1><p>계획한 예산 안에서 균형 있게 소비하고 있는지 확인해요.</p></div><label className="select-field"><Icon name="calendar" size={16} /><input type="month" value={month} onChange={(event) => setMonth(event.target.value || monthISO())} /></label></div>
            <div className="budget-summary-grid">
              <article className="budget-highlight"><span className="budget-highlight-icon"><Icon name="wallet" size={20} /></span><span>이번 달 예산</span><strong>{money(budget)}</strong><small>{monthLabel}</small><div className="budget-bar"><i style={{ width: `${Math.min(100, monthTotal / Math.max(budget, 1) * 100)}%` }} /></div></article>
              <article className="budget-stat"><span className="stat-icon mint"><Icon name="chart" size={18} /></span><span>현재까지 사용</span><strong>{money(monthTotal)}</strong><small><b className={monthChange > 0 ? "text-warn" : "text-good"}>{monthChange > 0 ? "+" : ""}{monthChange}%</b> 지난달 대비</small></article>
              <article className="budget-stat"><span className="stat-icon peach"><Icon name="sparkles" size={18} /></span><span>남은 예산</span><strong>{money(remaining)}</strong><small>{budget ? Math.max(0, Math.round(remaining / budget * 100)) : 0}%를 남겨두고 있어요</small></article>
            </div>
            <div className="report-grid">
              <article className="panel report-panel"><div className="panel-heading"><div><h2>카테고리별 사용 금액</h2><p>이번 달 소비를 카테고리로 나눠 봤어요</p></div><span className="report-total">{money(monthTotal)}</span></div>
                {categoryTotals.length ? <div className="category-bars">{categoryTotals.map((item) => <div className="category-bar-row" key={item.category}><span className="category-dot" style={{ backgroundColor: CATEGORY_COLORS[item.category] }} /><span className="bar-label">{item.category}</span><div className="bar-track"><i style={{ width: `${Math.max(3, item.amount / categoryTotals[0].amount * 100)}%`, background: CATEGORY_COLORS[item.category] }} /></div><b>{money(item.amount)}</b><small>{Math.round(item.amount / monthTotal * 100)}%</small></div>)}</div> : <EmptyState title="소비 기록이 필요해요" detail="지출을 등록하면 카테고리 리포트가 나타나요." />}
              </article>
              <article className="panel budget-edit-panel"><div className="budget-edit-illustration"><div className="illustration-coin">₩</div><div className="illustration-spark">✦</div><div className="illustration-base" /></div><h2>이번 달 예산 설정</h2><p>알맞은 예산을 정하고 소비 흐름을 관리해 보세요.</p><form onSubmit={setBudget}><label className="field"><span>월 예산</span><div className="amount-input"><input inputMode="numeric" type="number" min="1" placeholder={String(activeLedger.budget)} value={budgetValue} onChange={(event) => setBudgetValue(event.target.value)} /><span>원</span></div></label><button className="button button-primary" type="submit">예산 업데이트</button></form></article>
            </div>
          </section>}

          {page === "settlement" && <section>
            <div className="page-heading heading-with-controls"><div><span className="eyebrow"><span className="eyebrow-dot" /> GROUP SETTLEMENT</span><h1>공평하게 나누는 정산</h1><p>각자 결제한 금액을 모아 이번 달 1/N을 계산했어요.</p></div><label className="select-field"><Icon name="calendar" size={16} /><input type="month" value={month} onChange={(event) => setMonth(event.target.value || monthISO())} /></label></div>
            {activeLedger.kind === "personal" ? <div className="permission-note"><Icon name="users" size={19} /><div><strong>공동 장부를 선택해 주세요</strong><span>장부 선택 메뉴에서 공동 장부로 전환하면 멤버별 정산 내역을 볼 수 있어요.</span></div><button className="button button-secondary" onClick={() => setModal("group")}>공동 장부 만들기</button></div> : <>
              <div className="settlement-hero"><div className="settlement-hero-content"><span className="eyebrow">TOTAL GROUP SPENDING</span><h2>{money(monthTotal)}</h2><p>{monthLabel} · {ledgerMembers.length}명 균등 정산</p></div><div className="settlement-equals"><div><span>1인 분담 금액</span><strong>{money(settlement.share)}</strong></div><div className="equals-symbol">÷</div><span className="settlement-people"><Icon name="users" size={18} /> {ledgerMembers.length}명</span></div><span className="settlement-decoration settlement-decoration-one" /><span className="settlement-decoration settlement-decoration-two" /></div>
              <div className="settlement-grid"><article className="panel contribution-panel"><div className="panel-heading"><div><h2>멤버별 결제 현황</h2><p>결제한 금액과 1인 분담액을 비교해요.</p></div><span className="member-count-pill">{ledgerMembers.length}명 참여</span></div><div className="contribution-list">{settlement.contributions.map(({ member, amount }) => { const balance = amount - settlement.share; return <div className="contribution-row" key={member.id}><Avatar member={member} /><div className="contributor"><strong>{member.name}{member.id === activeMember.id && <small>나</small>}</strong><span>{ROLE_LABELS[memberRole(member)]}</span></div><div className="contribution-meter"><i style={{ width: `${Math.min(100, monthTotal ? amount / Math.max(...settlement.contributions.map((item) => item.amount), 1) * 100 : 0)}%`, background: member.color }} /></div><div className="contribution-value"><strong>{money(amount)}</strong><span className={balance >= 0 ? "text-good" : "text-warn"}>{balance >= 0 ? "+" : "−"}{money(Math.abs(balance))}</span></div></div>})}</div><div className="settlement-legend"><span><i className="legend-green" /> 더 낸 금액</span><span><i className="legend-orange" /> 보내야 할 금액</span></div></article>
                <article className="panel transfer-panel"><div className="panel-heading"><div><h2>정산 제안</h2><p>아래대로 보내면 정산이 끝나요.</p></div><span className="settlement-check"><Icon name="check" size={15} /></span></div>{settlement.transfers.length ? <div className="transfer-list">{settlement.transfers.map((transfer, index) => <div className="transfer-row" key={`${transfer.from}-${transfer.to}-${index}`}><div className="transfer-member"><Avatar member={data.members.find((member) => member.name === transfer.from)} size="sm" /><span>{transfer.from}</span></div><span className="transfer-arrow"><Icon name="arrow" size={16} /></span><div className="transfer-member"><Avatar member={data.members.find((member) => member.name === transfer.to)} size="sm" /><span>{transfer.to}</span></div><b>{money(transfer.amount)}</b></div>)}</div> : <div className="settled-empty"><span><Icon name="check" size={20} /></span><strong>모두 정산됐어요!</strong><p>멤버들의 결제 금액이 분담액과 같아요.</p></div>}<div className="settlement-note"><Icon name="shield" size={15} /> 데모 계산 결과예요. 송금은 직접 진행해 주세요.</div></article></div>
              <div className="settlement-footnote"><Icon name="sparkles" size={16} /> 1원 단위 차이는 장부 내림 처리 기준이며, 실제 송금 전 멤버들과 확인해 주세요.</div>
            </>}
          </section>}

          {page === "members" && <section>
            <div className="page-heading heading-with-controls"><div><span className="eyebrow"><span className="eyebrow-dot" /> PEOPLE & PERMISSIONS</span><h1>멤버와 권한 관리</h1><p>{activeLedger.kind === "group" ? `${activeLedger.name}의 멤버와 장부 권한을 관리해요.` : "공동 장부를 만들고 멤버를 초대해 함께 기록해 보세요."}</p></div>{activeLedger.kind === "group" && role === "owner" && <button className="button button-primary" onClick={() => { setMemberForm({ name: "", role: "member" }); setModal("member"); }} disabled={ledgerMembers.length >= 10}><Icon name="plus" size={17} /> 멤버 추가</button>}</div>
            {activeLedger.kind === "group" ? <><div className="group-summary-strip"><div className="group-summary-icon"><Icon name="users" size={20} /></div><div><strong>{activeLedger.name}</strong><span>최대 10명까지 함께 쓸 수 있어요</span></div><div className="group-summary-count">{ledgerMembers.length}<small> / 10명</small></div><button className="button button-secondary" onClick={copyInvite}><Icon name="copy" size={16} /> 초대 코드 복사</button></div>
              <div className="panel member-panel"><div className="panel-heading"><div><h2>장부 멤버</h2><p>역할에 따라 지출 수정 및 검수 권한이 달라요.</p></div><span className="permission-chip"><Icon name="shield" size={14} /> {ROLE_LABELS[memberRole(activeMember)]}로 이용 중</span></div>
                <div className="member-table"><div className="member-table-head"><span>멤버</span><span>역할</span><span>이번 달 결제</span><span>권한</span></div>{ledgerMembers.map((member) => { const thisRole = memberRole(member); const amount = monthExpenses.filter((expense) => expense.memberId === member.id).reduce((sum, expense) => sum + expense.amount, 0); return <div className="member-table-row" key={member.id}><div className="member-name-cell"><Avatar member={member} /><div><strong>{member.name}{member.id === activeMember.id && <small>나</small>}</strong><span>{thisRole === "owner" ? "장부 관리자" : "공동 장부 멤버"}</span></div></div><div>{role === "owner" && member.id !== activeMember.id ? <select className="role-select" value={thisRole} onChange={(event) => updateRole(member.id, event.target.value as Role)}>{(Object.keys(ROLE_LABELS) as Role[]).filter((key) => key !== "owner" || thisRole === "owner").map((key) => <option value={key} key={key}>{ROLE_LABELS[key]}</option>)}</select> : <span className={`role-pill role-${thisRole}`}>{ROLE_LABELS[thisRole]}</span>}</div><strong className="member-spend">{money(amount)}</strong><span className={`permission-text ${canEdit(thisRole, "group") ? "permitted" : ""}`}><Icon name={canEdit(thisRole, "group") ? "check" : "lock"} size={14} /> {canEdit(thisRole, "group") ? "등록·수정 가능" : "열람 전용"}</span></div>})}</div>
                <div className="role-guide"><h3><Icon name="shield" size={16} /> 역할별 권한 안내</h3><div className="role-guide-grid"><div><b>부장</b><span>멤버·권한 관리, 지출 등록·수정·검수</span></div><div><b>회계 · 부회계</b><span>지출 등록·수정, 검수 처리</span></div><div><b>일반 멤버</b><span>내역 열람 및 정산 확인</span></div></div></div>
              </div>
              <div className="demo-role-switch"><div><strong>역할 미리보기</strong><span>권한별 화면을 데모로 확인해 보세요.</span></div><select value={activeMember.id} onChange={(event) => updateData((current) => ({ ...current, activeMemberId: event.target.value }))}>{ledgerMembers.map((member) => <option value={member.id} key={member.id}>{member.name} · {ROLE_LABELS[memberRole(member)]}</option>)}</select><small><Icon name="lock" size={13} /> 화면 체험용 전환이며 실제 인증이 아닙니다.</small></div>
            </> : <div className="empty-ledger panel"><span className="empty-ledger-icon"><Icon name="users" size={24} /></span><h2>함께 쓰는 장부를 시작해 볼까요?</h2><p>최대 10명이 함께 지출을 기록하고, 역할별 권한과 1/N 정산까지 관리할 수 있어요.</p><div><button className="button button-primary" onClick={() => setModal("group")}><Icon name="plus" size={17} /> 공동 장부 만들기</button><button className="button button-secondary" onClick={() => { setJoinCode(""); setModal("join"); }}>초대 코드로 참여</button></div><div className="demo-code-note">데모 참여 코드 <b>MOA2026</b> · 이미 준비된 주말 산책 모임도 선택할 수 있어요.</div></div>}
          </section>}
        </main>
        <footer className="app-footer"><span>© 2026 MOA · 나의 소비를 모아보다</span><span><i /> {authMode === "cloud" ? `계정 동기화 · ${syncStatus}` : "기기 로컬 데모"} {cloudConflict && <button onClick={reloadCloudData}>최신 자료 불러오기</button>} <button onClick={logout}>{authMode === "cloud" ? "로그아웃" : "데모 종료"}</button></span></footer>
      </div>

      <nav className="mobile-nav" aria-label="하단 메뉴">{[
        { id: "home" as Page, icon: "home" as IconName, label: "홈" },
        { id: "expenses" as Page, icon: "list" as IconName, label: "내역" },
        { id: "receipt" as Page, icon: "receipt" as IconName, label: "기록" },
        { id: "settlement" as Page, icon: "wallet" as IconName, label: "정산" },
        { id: "members" as Page, icon: "users" as IconName, label: "멤버" },
      ].map((item) => <button className={page === item.id ? "active" : ""} key={item.id} onClick={() => switchPage(item.id)}><Icon name={item.icon} size={19} /><span>{item.label}</span></button>)}</nav>
      {menuOpen && <button className="mobile-scrim" aria-label="메뉴 닫기" onClick={() => setMenuOpen(false)} />}
      {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModal(null); setEditingExpense(null); } }}><div className="modal-card" role="dialog" aria-modal="true">
        <div className="modal-heading"><div><span className="modal-icon"><Icon name={modal === "group" || modal === "join" || modal === "member" ? "users" : "edit"} size={18} /></span><h2>{modal === "profile" ? "표시 이름 변경" : modal === "group" ? "새 공동 장부 만들기" : modal === "join" ? "초대 코드로 참여하기" : modal === "member" ? "멤버 추가" : editingExpense ? "지출 내역 수정" : "지출 직접 추가"}</h2></div><button className="icon-button" aria-label="닫기" onClick={() => { setModal(null); setEditingExpense(null); }}><Icon name="close" /></button></div>
        {modal === "profile" && <form className="modal-form" onSubmit={saveProfile}><p>이 이름은 이 계정의 모든 기기에 동기화됩니다.</p><label className="field"><span>표시 이름</span><input name="displayName" defaultValue={activeMember.name} maxLength={40} autoComplete="name" required /></label><button className="button button-primary modal-submit" type="submit">이름 저장</button></form>}
        {modal === "group" && <form className="modal-form" onSubmit={createGroup}><p>함께 관리할 장부를 만들고 초대 코드로 멤버를 불러오세요.</p><label className="field"><span>장부 이름</span><input name="groupName" placeholder="예: 주말 산책 모임" maxLength={24} required /></label><div className="modal-info"><Icon name="shield" size={16} /> 공동 장부는 최대 10명까지 사용할 수 있어요.</div><button className="button button-primary modal-submit" type="submit">공동 장부 만들기</button></form>}
        {modal === "join" && <form className="modal-form" onSubmit={joinGroup}><p>공동 장부 초대 코드를 입력해 참여하세요.</p><label className="field"><span>초대 코드</span><input value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="예: MOA2026" autoCapitalize="characters" required /></label><div className="modal-info"><Icon name="sparkles" size={16} /> 데모 코드 <b>MOA2026</b>으로 참여해 보세요.</div><button className="button button-primary modal-submit" type="submit">장부 참여하기</button></form>}
        {modal === "member" && <form className="modal-form" onSubmit={addMember}><p>공동 장부에 초대할 멤버 정보를 입력하세요.</p><label className="field"><span>표시 이름</span><input value={memberForm.name} onChange={(event) => setMemberForm({ ...memberForm, name: event.target.value })} placeholder="예: 김하늘" required /></label><label className="field"><span>역할</span><select value={memberForm.role} onChange={(event) => setMemberForm({ ...memberForm, role: event.target.value as Role })}>{(Object.keys(ROLE_LABELS) as Role[]).filter((key) => key !== "owner").map((key) => <option key={key} value={key}>{ROLE_LABELS[key]}</option>)}</select></label><button className="button button-primary modal-submit" type="submit">멤버 추가하기</button></form>}
        {modal === "expense" && <form className="modal-form" onSubmit={saveExpense}><p>장부 지출 내역을 수정하거나 새로 등록할 수 있어요.</p><div className="form-grid"><label className="field"><span>날짜</span><input type="date" name="date" defaultValue={editingExpense?.date ?? todayISO()} required /></label><label className="field"><span>카테고리</span><select name="category" defaultValue={editingExpense?.category ?? "식비"}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label></div><label className="field"><span>상호명</span><input name="merchant" defaultValue={editingExpense?.merchant} placeholder="예: 동네 식탁" required /></label><label className="field"><span>금액</span><input name="amount" type="number" min="1" defaultValue={editingExpense?.amount} placeholder="0" required /></label><label className="field"><span>메모</span><input name="memo" defaultValue={editingExpense?.memo} placeholder="간단한 메모" /></label><button className="button button-primary modal-submit" type="submit">저장하기</button></form>}
      </div></div>}
      {toast && <div className="toast"><span><Icon name="check" size={16} /></span>{toast}</div>}
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><span><Icon name="receipt" size={20} /></span><strong>{title}</strong><p>{detail}</p></div>;
}

function ExpenseList({ expenses, members, canManage, canVerify, onEdit, onDelete, onVerify, showDate = false }: {
  expenses: Expense[];
  members: Member[];
  canManage: boolean;
  canVerify: boolean;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
  onVerify: (expense: Expense) => void;
  showDate?: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!expenses.length) return <div className="panel no-expenses"><EmptyState title="지출 내역이 없어요" detail="검색 조건을 바꾸거나 새 지출을 기록해 보세요." /></div>;
  const groups = showDate ? expenses.reduce<Record<string, Expense[]>>((result, expense) => {
    (result[expense.date] ??= []).push(expense);
    return result;
  }, {}) : { "최근 기록": expenses };
  return <div className={`expense-groups ${showDate ? "show-dates" : ""}`}>{Object.entries(groups).map(([date, items]) => <section className="expense-date-group" key={date}><div className="expense-date-heading"><span>{date === "최근 기록" ? "최근 기록" : dateLabel(date)}</span><small>{items.length}건</small></div><div className="expense-list">{items.map((expense) => { const member = members.find((item) => item.id === expense.memberId); return <article className="expense-row" key={expense.id}>
    <div className="expense-category-icon" style={{ color: CATEGORY_COLORS[expense.category], background: `${CATEGORY_COLORS[expense.category]}16` }}><CategorySymbol category={expense.category} /></div>
    <div className="expense-info"><div className="expense-title-line"><strong>{expense.merchant}</strong>{expense.receiptData && <span className="receipt-tag"><Icon name="receipt" size={11} /> 영수증</span>}</div><div className="expense-subline"><span>{expense.category}</span><i />{member && <><Avatar member={member} size="sm" /><span>{member.name}</span></>}<span className="expense-memo">{expense.memo || "메모 없음"}</span></div></div>
    <div className="expense-amount-col"><strong>−{money(expense.amount)}</strong><div>{showDate && <span>{shortDate(expense.date)}</span>}{member && <span className={`verify-mark ${expense.verified ? "verified" : ""}`} title={expense.verified ? "검수 완료" : "미검수"}>{expense.verified ? <Icon name="check" size={12} /> : <Icon name="more" size={12} />}</span>}</div></div>
    <button className="expense-more icon-button subtle" aria-label={`${expense.merchant} 옵션`} onClick={() => setOpenId(openId === expense.id ? null : expense.id)}><Icon name="more" size={18} /></button>
    {openId === expense.id && <div className="expense-popover">{expense.receiptData && <button onClick={() => { const windowRef = window.open(); if (windowRef) windowRef.document.write(`<img src="${expense.receiptData}" style="max-width:100%;height:auto;margin:auto;display:block" alt="영수증" />`); setOpenId(null); }}><Icon name="image" size={15} /> 영수증 보기</button>}{canVerify && <button onClick={() => { onVerify(expense); setOpenId(null); }}><Icon name="check" size={15} /> {expense.verified ? "검수 취소" : "검수 완료"}</button>}{canManage && <button onClick={() => { onEdit(expense); setOpenId(null); }}><Icon name="edit" size={15} /> 수정하기</button>}{canManage && <button className="danger-action" onClick={() => { onDelete(expense); setOpenId(null); }}><Icon name="trash" size={15} /> 삭제하기</button>}{!canManage && !canVerify && <span className="popover-locked"><Icon name="lock" size={14} /> 열람 전용</span>}</div>}
  </article>; })}</div></section>)}</div>;
}

function CategorySymbol({ category }: { category: Category }) {
  const symbols: Record<Category, string> = { 식비: "🍚", 카페: "☕", 교통: "🚇", 장보기: "🛍", 생활: "🏠", 모임: "🎉", 기타: "✦" };
  return <span aria-hidden="true">{symbols[category]}</span>;
}

export default App;
