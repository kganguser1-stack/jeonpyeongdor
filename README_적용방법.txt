전평도르 홈페이지 업데이트 안내

포함 파일: index.html, styles.css, app.js, upgrade_vote_super_admin.sql

중요: 기존 config.js는 ZIP에 넣지 않았습니다. GitHub 저장소의 기존 config.js(Supabase URL 및 anon/publishable key)를 그대로 유지하세요.

적용 순서
1. 기존 GitHub 저장소를 백업합니다.
2. ZIP 안의 index.html, styles.css, app.js를 저장소 루트에 덮어씁니다. 파일을 하위 폴더에 넣지 마세요.
3. config.js는 절대 교체하거나 삭제하지 마세요.
4. 최고 관리자 투표 변경/취소 기능을 처음 적용하는 경우에만 Supabase SQL Editor에서 upgrade_vote_super_admin.sql을 실행합니다. 이미 실행했다면 다시 실행할 필요가 없습니다.
5. GitHub Pages 배포 후 Ctrl+Shift+R로 강력 새로고침합니다.

카운트다운 목표: 2026-12-28 00:00 (한국 표준시). 실제 시상식 시작 시각이 정해지면 app.js의 updateCountdown 함수 안의 날짜 문자열을 수정하세요.
