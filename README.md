# FunTogether MVP

친구들의 이동시간이 비슷한 만남 지역 1곳과 그 동네 식당 3~4곳을 추천하고, 친구들이 링크로 식당에 투표해 정하는 모바일 웹입니다.
기획 문서: [docs/PRD.md](docs/PRD.md)

## 흐름
1. 총무가 `/`에서 모임 정보, 친구 이름·출발역(서울 지하철역 307곳 중 선택), 모임 취향을 입력
2. 공평 점수가 가장 좋은 지역 1곳 + 식당 4곳 추천 (총무 화면 `/m/{id}`)
   - "다른 지역": 지금 지역을 빼고 다음 지역으로 재추천
   - 식당별 "교체": 그 식당만 같은 지역의 다른 식당으로 바꿈
3. "투표 링크 만들기" → 친구들은 `/v/{id}`에서 이름을 고르고 식당 1곳에 투표(로그인·입력 없음)
4. 총무가 마감하면 1위 식당으로 확정(동률이면 총무가 식당 카드에서 직접 확정)

## 실행
```bash
npm install
cp .env.example .env.local   # 선택: API 키 입력
npm run dev                   # http://localhost:3000
```

## 배포 (Vercel)
1. [vercel.com/new](https://vercel.com/new)에서 이 GitHub 저장소를 Import → Framework는 Next.js 자동 인식, 그대로 Deploy
2. 프로젝트 > Storage > Create Database > Upstash for Redis(Free 플랜) → Connect 단계에서 Custom Prefix를 `KV`로 입력 → `KV_REST_API_URL`, `KV_REST_API_TOKEN` 환경변수가 자동 추가됨
3. Deployments에서 Redeploy. 이후 `main`에 push할 때마다 자동 배포

Redis를 연결하지 않으면 서버 임시 폴더에 저장돼 모임이 금방 사라지고, 친구 투표가 합쳐지지 않을 수 있습니다.

## 구조
- `src/data/stations.json` — 서울 지하철·광역철도 역 307곳(이름, 좌표, 노선, 별칭)
- `src/data/restaurants.json` — 후보 상권 48곳 반경 650m 식당 스냅샷(상권당 최대 150곳, 체인점 제외)
- `src/lib/stations.ts` — 역 검색(이름·별칭·초성), 노선별 목록, 후보 상권
- `src/lib/fairness.ts` — 공평성 점수 `max(t) + 0.5·(max−min) + 3·환승` (PRD 4장)
- `src/lib/transit.ts` — ODsay 경로 조회, 키가 없으면 직선거리 기반 추정
- `src/lib/restaurants.ts` — 식당 점수(음식 종류·주종·분위기 일치 + 역까지 거리, 비음주 친구·못 먹는 음식 반영)와 업종이 겹치지 않는 4곳 선정
- `src/lib/recommend.ts` — 지역 1곳 선정(식당 3곳 미만인 지역은 건너뜀), 식당 교체, 집계
- `src/lib/store.ts` — Redis(Upstash, 배포용) 또는 `.data/meetings.json` 파일(로컬), 약속일 30일 후 삭제. 투표는 친구별 해시 필드로 저장해 동시 투표가 겹치지 않음

## 데이터 출처
역·식당 위치는 OpenStreetMap 데이터(© OpenStreetMap contributors, ODbL)를 2026-12-04에 내려받아 가공했습니다.
화면 아래에 출처를 표시해야 합니다. `KAKAO_REST_API_KEY`가 있으면 식당은 카카오 로컬 검색을 먼저 쓰고, 결과가 3곳 미만이면 스냅샷으로 돌아갑니다.

## 알려진 한계
- OSM 식당은 평점·가격·영업시간이 없고, 음식 종류·주종·분위기는 상호명과 업종 태그로 추정합니다. 예산은 아직 반영되지 않습니다.
- 일부 상권(노원, 오목교, 가산디지털단지 등)은 OSM 등록 식당이 적어 추천에서 빠질 수 있습니다.
- 키가 없으면 이동시간은 추정치입니다.
