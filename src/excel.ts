import type { Expense, TripSettings } from "./types";
import { CATEGORIES } from "./types";

const EXTRA_ROWS = 300; // 엑셀에서 직접 추가 입력할 수 있도록 수식을 미리 채워 둘 빈 행 수
const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F5FD8" } } as const;
const INPUT_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF4CC" } } as const;
const WON = '#,##0"원"';

/** 수식이 연결된 엑셀 장부(.xlsx)를 만들어 내려받습니다. */
export async function exportExcel(expenses: Expense[], settings: TripSettings): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  book.calcProperties.fullCalcOnLoad = true; // 엑셀에서 열 때 수식 전체 재계산
  const summary = book.addWorksheet("요약");
  const sheet = book.addWorksheet("지출내역", { views: [{ state: "frozen", ySplit: 1 }] });
  const lastRow = expenses.length + EXTRA_ROWS + 1;
  const range = (col: string) => `지출내역!$${col}$2:$${col}$${lastRow}`;

  /* ---------- 지출내역 ---------- */
  sheet.columns = [
    { header: "날짜", key: "date", width: 12 },
    { header: "사용처", key: "merchant", width: 24 },
    { header: "분류", key: "category", width: 11 },
    { header: "작성자", key: "author", width: 10 },
    { header: "통화", key: "currency", width: 7 },
    { header: "현지 금액", key: "local", width: 12 },
    { header: "환율(비우면 기준환율)", key: "rate", width: 12 },
    { header: "원화 직접입력", key: "krwInput", width: 13 },
    { header: "원화 금액(자동)", key: "krw", width: 15 },
    { header: "메모", key: "memo", width: 28 },
    { header: "영수증", key: "receipt", width: 10 },
  ];
  sheet.getRow(1).eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  sheet.getRow(1).height = 30;

  const sorted = [...expenses].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (let r = 2; r <= lastRow; r++) {
    const expense = sorted[r - 2];
    const row = sheet.getRow(r);
    if (expense) {
      const isLocal = expense.currency === "LOCAL";
      row.getCell(1).value = new Date(`${expense.date}T00:00:00Z`);
      row.getCell(2).value = expense.merchant;
      row.getCell(3).value = expense.category;
      row.getCell(4).value = expense.author;
      row.getCell(5).value = isLocal ? settings.currencyCode : "KRW";
      if (isLocal) {
        row.getCell(6).value = expense.localAmount;
        row.getCell(7).value = expense.exchangeRate;
      } else {
        row.getCell(8).value = expense.krwAmount;
      }
      row.getCell(10).value = expense.memo;
      if (expense.receiptUrl) row.getCell(11).value = { text: "보기", hyperlink: expense.receiptUrl };
      if (expense.receiptUrl) row.getCell(11).font = { color: { argb: "FF2F5BD8" }, underline: true };
    }
    // 원화 = 직접입력 값이 있으면 그 값, 아니면 현지금액 × 환율(비어 있으면 요약 시트의 기준 환율)
    row.getCell(9).value = {
      formula: `IF(H${r}<>"",H${r},IF(F${r}="","",ROUND(F${r}*IF(G${r}="",요약!$B$5,G${r}),0)))`,
      result: expense ? expense.krwAmount : "",
    } as never;
    row.getCell(1).numFmt = "yyyy-mm-dd";
    row.getCell(6).numFmt = "#,##0.##";
    row.getCell(7).numFmt = "#,##0.####";
    row.getCell(8).numFmt = WON;
    row.getCell(9).numFmt = WON;
    row.getCell(9).font = { bold: true };
    row.getCell(3).dataValidation = { type: "list", allowBlank: true, formulae: [`"${CATEGORIES.join(",")}"`] };
  }
  sheet.autoFilter = { from: "A1", to: "K1" };

  /* ---------- 요약 ---------- */
  summary.columns = [{ width: 18 }, { width: 18 }, { width: 10 }, { width: 10 }];
  summary.getCell("A1").value = `${settings.tripName} 장부`;
  summary.getCell("A1").font = { bold: true, size: 16 };
  summary.getCell("A2").value = "노란 칸은 직접 고칠 수 있어요. 지출내역 시트에 행을 추가하면 아래 합계가 자동으로 바뀝니다.";
  summary.getCell("A2").font = { color: { argb: "FF888888" }, size: 9 };

  const total = expenses.reduce((sum, e) => sum + e.krwAmount, 0);
  const kv: [string, unknown, string?, boolean?][] = [
    ["예산", settings.budgetKrw, WON, true],
    [`기준 환율 (1 ${settings.currencyCode})`, settings.exchangeRate, '#,##0.####"원"', true],
    ["총 지출", { formula: `SUM(${range("I")})`, result: total }, WON],
    ["잔액", { formula: "B4-B6", result: settings.budgetKrw - total }, WON],
    ["예산 사용률", { formula: 'IF(B4=0,"",B6/B4)', result: settings.budgetKrw ? total / settings.budgetKrw : "" }, "0.0%"],
    ["지출 건수", { formula: `COUNT(${range("I")})`, result: expenses.length }, "0\"건\""],
  ];
  kv.forEach(([label, value, fmt, input], i) => {
    const r = 4 + i;
    summary.getCell(`A${r}`).value = label;
    summary.getCell(`A${r}`).font = { bold: true };
    const cell = summary.getCell(`B${r}`);
    cell.value = value as never;
    if (fmt) cell.numFmt = fmt;
    if (input) cell.fill = INPUT_FILL;
  });
  summary.getCell("B7").font = { bold: true, color: { argb: "FFD03A3A" } };

  const table = (startRow: number, title: string, keyHeader: string, keys: (string | Date)[], col: string, pick: (e: Expense) => string, keyFmt?: string) => {
    summary.getCell(`A${startRow}`).value = title;
    summary.getCell(`A${startRow}`).font = { bold: true, size: 13 };
    const head = summary.getRow(startRow + 1);
    [keyHeader, "금액", "건수", "비율"].forEach((text, i) => {
      const cell = head.getCell(i + 1);
      cell.value = text;
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    });
    keys.forEach((key, i) => {
      const r = startRow + 2 + i;
      const keyText = key instanceof Date ? key.toISOString().slice(0, 10) : key;
      const matched = expenses.filter((e) => pick(e) === keyText);
      const sum = matched.reduce((acc, e) => acc + e.krwAmount, 0);
      summary.getCell(`A${r}`).value = key;
      if (keyFmt) summary.getCell(`A${r}`).numFmt = keyFmt;
      summary.getCell(`B${r}`).value = { formula: `SUMIF(${range(col)},A${r},${range("I")})`, result: sum } as never;
      summary.getCell(`B${r}`).numFmt = WON;
      summary.getCell(`C${r}`).value = { formula: `COUNTIF(${range(col)},A${r})`, result: matched.length } as never;
      summary.getCell(`D${r}`).value = { formula: `IF($B$6=0,"",B${r}/$B$6)`, result: total ? sum / total : "" } as never;
      summary.getCell(`D${r}`).numFmt = "0.0%";
    });
    return startRow + 3 + keys.length;
  };

  const authors = [...new Set([...settings.authors, ...expenses.map((e) => e.author)])];
  const dates = [...new Set(sorted.map((e) => e.date))].map((d) => new Date(`${d}T00:00:00Z`));
  let next = table(11, "분류별 지출", "분류", CATEGORIES, "C", (e) => e.category);
  next = table(next, "작성자별 지출", "작성자", authors, "D", (e) => e.author);
  table(next, "날짜별 지출", "날짜", dates, "A", (e) => e.date, "yyyy-mm-dd");

  const buffer = await book.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${settings.tripName}-장부-${new Date().toISOString().slice(0, 10)}.xlsx`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
