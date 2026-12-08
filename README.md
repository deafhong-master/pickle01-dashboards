# 📊 pickle01-dashboards

미니앱 4종의 정적 사본을 GitHub Pages로 서비스하는 저장소입니다.
페이지는 `scripts/sync_github_pages.sh`가 미니앱 게시 직후 자동으로 갱신합니다.

| 사이트 | 경로 | 원본 |
| --- | --- | --- |
| 📈 한국장 관심종목 | [`apps/krx-watchlist/`](apps/krx-watchlist/) | `apps/krx-watchlist/` + `stocks/publish_app.py` |
| 🥇 ICT 세션·매크로 통계 | [`apps/ict-tracker/`](apps/ict-tracker/) | `apps/ict-tracker/publish.py` |
| 💵 미장 배당주·리밸런싱 | [`apps/us-dividends/`](apps/us-dividends/) | `apps/us-dividends/publish.py` |
| 🎉 휴일에 뭐하지? | [`apps/holiday-events/`](apps/holiday-events/) | `apps/holiday-events/publish.py` |

- 메인 포털: `index.html`
- 갱신 시각: `manifest.json`
- 이 폴더의 `apps/` 아래 파일은 스크립트가 만드는 사본이므로 직접 고치지 마세요. 원본을 고친 뒤 스크립트를 다시 실행합니다.

> 정보 제공용입니다. 투자 판단과 매매는 이용자 본인의 몫입니다.
