# SKALA 4기 판교 3반 수료 회식 🍻

초대장 `/`에서 이름을 입력하고 **참석 확정**을 누르면 SQLite에 등록됩니다. 공개 화면에는 총인원만 보입니다. 총무는 `/check`에 로그인하여 참석자 이름과 등록 시각(한국 시간)을 확인할 수 있습니다. 같은 브라우저에서 다시 제출하면 이름을 갱신합니다. 다른 기기에서는 별도 응답으로 집계됩니다. 슬랙 이모지와는 연동되지 않습니다.

## 실행

Node.js 22.13 이상에서 실행합니다. 별도 패키지 설치는 필요 없습니다.

```sh
npm run build
npm start
```

초대장은 `http://localhost:3000/`, 총무 화면은 `http://localhost:3000/check`입니다. 첫 실행 시 총무 비밀번호를 무작위로 생성해 `data/admin-password`에 저장합니다. 비밀번호를 직접 관리하려면 서버 환경 변수 `ADMIN_PASSWORD`에 12자 이상 값을 설정합니다. 재시작하면 관리자는 다시 로그인해야 합니다. 명단은 `data/attendance.sqlite`에 유지됩니다.

## 배포

백엔드와 프런트엔드를 같은 주소에서 실행합니다. 정적 파일만 호스팅하면 명단 저장과 로그인을 사용할 수 없습니다.

```sh
docker build -t skala-dinner .
docker run -d --name skala-dinner --restart unless-stopped \
  -p 127.0.0.1:3000:3000 -v skala-dinner-data:/app/data \
  -e PUBLIC_ORIGIN=https://dinner.example.com skala-dinner
```

`PUBLIC_ORIGIN`에 실제 HTTPS 주소를 입력하고 해당 도메인의 리버스 프록시가 앱의 3000번 포트로 요청을 전달하도록 설정합니다. 컨테이너에서 자동 생성된 총무 비밀번호는 서버 관리자가 `docker exec skala-dinner cat /app/data/admin-password`로 확인할 수 있습니다. 비밀번호와 DB를 배포 파일이나 커밋에 포함하지 마세요.

## 수정

- 행사 시각, 장소, 응답 마감일, 슬랙 링크, 메뉴는 `src/main.js`의 `CONFIG`에 있습니다.
- 초대 문구와 디자인은 `src/index.html`, `src/style.css`에서 수정한 뒤 `npm run build`로 `dist/index.html`을 갱신합니다. 사진과 영상은 `src/assets/`에서 `dist/assets/`로 복사됩니다. 웹 폰트는 CDN에서 불러옵니다.
- 총무 화면은 `check.mjs`, 참석 저장과 로그인 처리는 `server.mjs`에 있습니다.
