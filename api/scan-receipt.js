// Vercel Serverless Function: 영수증 사진 → Gemini로 내용 인식
// 필요한 환경변수: GEMINI_API_KEY (서버 전용), VITE_SUPABASE_URL · VITE_SUPABASE_ANON_KEY (로그인 확인용)

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const CATEGORIES = ["식비", "간식", "교통", "숙박", "입장·체험", "사역·선교", "기타"];

const schema = {
  type: "OBJECT",
  properties: {
    merchant: { type: "STRING", description: "가게/상호 이름. 원문 언어 그대로 두되 읽기 어려운 문자는 영문 표기로" },
    date: { type: "STRING", description: "결제 날짜 YYYY-MM-DD, 없으면 빈 문자열" },
    total: { type: "NUMBER", description: "최종 결제 총액(팁·세금 포함 Grand Total). 없으면 0" },
    currency: { type: "STRING", description: "ISO 4217 통화 코드 (예: THB, PHP, VND, KRW, USD)" },
    category: { type: "STRING", enum: CATEGORIES },
    memo: { type: "STRING", description: "주요 품목 요약, 한국어로 30자 이내" },
  },
  required: ["merchant", "date", "total", "currency", "category", "memo"],
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 지원합니다." });

  if (!(await isSignedIn(req.headers.authorization))) {
    return res.status(401).json({ error: "로그인이 필요합니다. 다시 로그인해 주세요." });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "서버에 GEMINI_API_KEY가 설정되지 않았습니다." });

  const { image, currencyHint } = req.body ?? {};
  if (typeof image !== "string" || image.length < 100 || image.length > 4_000_000) {
    return res.status(400).json({ error: "영수증 이미지가 올바르지 않습니다." });
  }

  const prompt = [
    "이 사진은 해외 비전트립 중 받은 영수증입니다. 내용을 읽어 JSON으로 답하세요.",
    `현지 통화는 보통 ${currencyHint || "알 수 없음"} 입니다. 영수증에 통화 표시가 없으면 이 통화로 간주하세요.`,
    "total은 최종 결제 금액(숫자만, 쉼표 없이)입니다. 소계가 아니라 최종 합계를 고르세요.",
    `category는 다음 중 하나: ${CATEGORIES.join(", ")}.`,
    "영수증이 아니거나 읽을 수 없으면 merchant는 빈 문자열, total은 0으로 답하세요.",
  ].join("\n");

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: image } }, { text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 },
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message = body?.error?.message || `Gemini 오류 (${response.status})`;
      return res.status(502).json({ error: `영수증 인식 실패: ${message}` });
    }
    const text = body?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    const parsed = JSON.parse(text);
    return res.status(200).json({
      merchant: String(parsed.merchant ?? "").slice(0, 100),
      date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date ?? "") ? parsed.date : "",
      total: Number(parsed.total) > 0 ? Number(parsed.total) : 0,
      currency: String(parsed.currency ?? "").toUpperCase().slice(0, 3),
      category: CATEGORIES.includes(parsed.category) ? parsed.category : "기타",
      memo: String(parsed.memo ?? "").slice(0, 60),
    });
  } catch {
    return res.status(502).json({ error: "영수증 인식 중 오류가 났어요. 직접 입력해 주세요." });
  }
}

/** Supabase 로그인 토큰이 유효한지 Supabase Auth에 물어봅니다. */
async function isSignedIn(authorization) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey || typeof authorization !== "string" || !authorization.startsWith("Bearer ") || authorization.length < 20) return false;
  try {
    const response = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: authorization } });
    return response.ok;
  } catch {
    return false;
  }
}
