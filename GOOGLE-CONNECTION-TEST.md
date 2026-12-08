# 구글 연결 테스트 전용 버전

2026-12-08 최신 디자인과 기존 서버 파일을 모두 유지하고, 고객정보에 접근하지 않는 진단 API만 추가했습니다. 아직 구글로 고객정보를 저장하는 기능은 없습니다. 실제 접수를 활성화하지 마세요.

Vercel Production 환경변수: APP_URL, GAS_WEB_APP_URL, GAS_SHARED_SECRET. 비밀값은 저장소에 업로드하지 않습니다.

GitHub 기존 저장소에 덮어쓰기 후 Vercel lg-wedding-i5kb 프로젝트 자동 배포가 Ready가 되면 https://lg-noeun-wedding.vercel.app/api/connection-check 에 접속합니다. 성공 응답: {"ok":true,"google":"connected","intake":"disabled"}. 오류 코드는 연결 실패 원인을 구분하는 데 사용합니다. 브라우저에는 비밀값이 표시되지 않습니다.

이 버전은 테스트용이며 상업용 서비스가 아닙니다. README.md의 Supabase 관련 설명은 기존 버전 참고용입니다. 신규 가입하지 않습니다. 진단 경로는 정식 버전에서 제거하거나 보호해야 합니다.
