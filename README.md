# 비전트립 공동 장부 (중고등부 해외 비전트립)

React + Vite + Supabase. 4~5명의 담당자가 공용 입장 비밀번호로 하나의 링크를 함께 사용합니다.

- 현지 화폐 ↔ 원화 자동 환산 (기준 환율은 DB `trip_settings`에 저장, 모두에게 동일 적용)
- 지출마다 현지 금액·적용 환율·원화 금액을 모두 저장, 합계/잔액은 원화 기준
- 영수증 사진: 브라우저에서 가로 1000px / JPEG 0.75로 압축 → Supabase Storage `receipts` 버킷 업로드
- 작성자 버튼 선택 또는 직접 입력, CSV 내보내기

## 로컬 실행
1. Supabase SQL Editor에서 `supabase/schema.sql` 실행
2. `.env.example`을 `.env.local`로 복사하고 값 입력
3. `npm install && npm run dev`

## 보안 참고
공용 비밀번호(`VITE_APP_PASSCODE`)는 화면 잠금용입니다. 빌드된 JS에 포함되며, anon 키로 DB에 직접 접근하는 것을 막지는 못합니다.
링크와 비밀번호는 담당자끼리만 공유하고, 여행이 끝나면 Supabase에서 anon 정책을 삭제하거나 키를 재발급하세요.

`api/` 폴더(이전 Azure Functions 백엔드)는 더 이상 사용하지 않으며 `.vercelignore`로 배포에서 제외됩니다.
