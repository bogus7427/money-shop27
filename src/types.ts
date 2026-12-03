export type Role = "owner" | "accountant" | "vice-accountant" | "member";
export type LedgerKind = "personal" | "group";
export type Category =
  | "식비"
  | "카페"
  | "교통"
  | "장보기"
  | "생활"
  | "모임"
  | "기타";

export interface Member {
  id: string;
  name: string;
  color: string;
  role: Role;
}

export interface Ledger {
  id: string;
  name: string;
  kind: LedgerKind;
  inviteCode?: string;
  memberIds: string[];
  roles?: Record<string, Role>;
  budget: number;
}

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
}

export interface Expense {
  id: string;
  ledgerId: string;
  date: string;
  merchant: string;
  category: Category;
  amount: number;
  memo: string;
  memberId: string;
  verified: boolean;
  receiptData?: string;
  items?: ReceiptItem[];
}

export interface AppData {
  members: Member[];
  ledgers: Ledger[];
  expenses: Expense[];
  activeLedgerId: string;
  activeMemberId: string;
  session: boolean;
}

export const CATEGORIES: Category[] = [
  "식비",
  "카페",
  "교통",
  "장보기",
  "생활",
  "모임",
  "기타",
];

export const CATEGORY_COLORS: Record<Category, string> = {
  식비: "#6274e8",
  카페: "#a486e8",
  교통: "#51b9a2",
  장보기: "#e5aa54",
  생활: "#e47e88",
  모임: "#58a4d5",
  기타: "#9ba3b5",
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: "부장",
  accountant: "회계",
  "vice-accountant": "부회계",
  member: "일반 멤버",
};

export const canEdit = (role: Role | undefined, kind: LedgerKind) =>
  kind === "personal" || (role !== undefined && role !== "member");

const today = new Date();
const dateOffset = (offset: number) => {
  const date = new Date(today);
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
};

export function createInitialData(): AppData {
  const members: Member[] = [
    { id: "minji", name: "김민지", color: "#6374e8", role: "owner" },
    { id: "junho", name: "박준호", color: "#e1a34e", role: "accountant" },
    { id: "sujin", name: "이수진", color: "#d9798a", role: "vice-accountant" },
    { id: "doyun", name: "최도윤", color: "#4aa890", role: "member" },
    { id: "yuna", name: "정유나", color: "#8c70ce", role: "member" },
  ];
  const ledgers: Ledger[] = [
    { id: "personal", name: "내 가계부", kind: "personal", memberIds: ["minji"], budget: 1200000 },
    {
      id: "weekend",
      name: "주말 산책 모임",
      kind: "group",
      inviteCode: "MOA2026",
      memberIds: members.map((member) => member.id),
      roles: Object.fromEntries(members.map((member) => [member.id, member.role])),
      budget: 500000,
    },
  ];
  const expenses: Expense[] = [
    { id: "e1", ledgerId: "personal", date: dateOffset(-1), merchant: "마켓컬리", category: "장보기", amount: 42800, memo: "이번 주 식재료", memberId: "minji", verified: true },
    { id: "e2", ledgerId: "personal", date: dateOffset(-2), merchant: "블루보틀 성수", category: "카페", amount: 13800, memo: "라떼와 디저트", memberId: "minji", verified: true },
    { id: "e3", ledgerId: "personal", date: dateOffset(-4), merchant: "서울교통공사", category: "교통", amount: 6500, memo: "교통카드 충전", memberId: "minji", verified: true },
    { id: "e4", ledgerId: "personal", date: dateOffset(-6), merchant: "동네식탁", category: "식비", amount: 24500, memo: "점심 식사", memberId: "minji", verified: true },
    { id: "e5", ledgerId: "weekend", date: dateOffset(-1), merchant: "을지로 골목식당", category: "식비", amount: 86000, memo: "토요일 점심 모임", memberId: "junho", verified: true, items: [{ id: "i1", name: "모둠전", quantity: 2, price: 24000 }, { id: "i2", name: "막걸리", quantity: 4, price: 9500 }] },
    { id: "e6", ledgerId: "weekend", date: dateOffset(-2), merchant: "카페 온도", category: "카페", amount: 32700, memo: "산책 후 커피", memberId: "sujin", verified: true },
    { id: "e7", ledgerId: "weekend", date: dateOffset(-3), merchant: "따릉이", category: "교통", amount: 12000, memo: "자전거 이용권", memberId: "minji", verified: true },
    { id: "e8", ledgerId: "weekend", date: dateOffset(-5), merchant: "피크닉마켓", category: "장보기", amount: 54100, memo: "피크닉 준비물", memberId: "doyun", verified: false },
    { id: "e9", ledgerId: "weekend", date: dateOffset(-7), merchant: "한강 포장마차", category: "모임", amount: 73000, memo: "저녁 모임", memberId: "yuna", verified: true },
    { id: "e10", ledgerId: "weekend", date: dateOffset(-9), merchant: "동네마트", category: "장보기", amount: 28400, memo: "물과 간식", memberId: "minji", verified: true },
  ];
  return { members, ledgers, expenses, activeLedgerId: "personal", activeMemberId: "minji", session: false };
}
