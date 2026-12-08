# SKALA 4기 판교 3반 수료 회식 🍻

초대장 `/`에서 **이름**을 입력하고 **참석 확정**을 누르세요. 이름의 앞뒤 공백을 제거하고 유니코드 NFC로 비교해, 같은 이름이 없을 때만 등록합니다. 다시 제출해도 기존 이름과 등록 시각, 인원은 바뀌지 않습니다. 같은 브라우저에서 다른 이름을 바로 등록할 수 있습니다.

명단은 PostgreSQL에 저장되며 공개 화면에는 총인원만 표시됩니다. 총무는 `/check`에서 비밀번호로 로그인해 참석자별 이름과 등록 시각(한국 시간)을 확인할 수 있습니다.

- **이름 수정** → 새 이름 입력 → **저장**. 처음 등록한 시각은 바뀌지 않습니다. 공개 등록과 같은 기준으로 이미 등록된 이름은 사용할 수 없습니다.
- **삭제**를 누르면 대상자의 이름과 등록 시각이 표시됩니다. **취소**하면 명단으로 돌아가고, **삭제 확인**을 눌러야 해당 한 명만 삭제됩니다. 기존 동명이인은 자동으로 합치거나 삭제하지 않습니다.
- 다른 창에서 먼저 수정하거나 삭제한 항목은 오래된 화면에서 바꿀 수 없습니다. 명단을 다시 열어 확인하세요.

## Docker Compose로 실행

배포 환경에 `ADMIN_PASSWORD`(총무 로그인용, 12자 이상)와 `POSTGRES_PASSWORD`(DB 접속용)를 서로 다른 Secret 값으로 등록합니다. 로컬에서는 저장소 루트의 `.env`에도 설정할 수 있습니다. 이 파일은 Git에서 제외됩니다.

```sh
docker compose up -d --build
```

초대장은 `http://localhost:3000/`, 총무 화면은 `http://localhost:3000/check`입니다. Compose가 총무 비밀번호를 앱 컨테이너의 `/run/secrets/admin_password` 파일에 마운트합니다. PostgreSQL 데이터는 `pgdata` 볼륨에 보관됩니다. HTTPS로 배포할 때는 `PUBLIC_ORIGIN`에 외부 주소를 설정하고 리버스 프록시를 앱의 3000번 포트에 연결하세요.

## 외부 PostgreSQL과 연결

Node.js 22.13 이상이 필요합니다. 런타임에 `DATABASE_URL` 또는 `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`를 주입하세요. DB 사용자는 첫 실행 때 대상 스키마에 `guests` 테이블을 만들 수 있어야 합니다.

```sh
npm ci
npm run build
npm start
```

### 총무 로그인 Secret

- **환경변수**로 주입할 때는 `ADMIN_PASSWORD`에 실제 로그인 비밀번호를 설정합니다.
- **파일**로 마운트할 때는 `ADMIN_PASSWORD_FILE`에 해당 파일 경로를 설정합니다. 파일 끝 개행 한 개는 제거합니다.
- 두 방식 중 하나를 선택합니다. 둘 다 생략하면 로컬 개발용 무작위 비밀번호를 `data/admin-password`에 생성합니다. Secret 변경 후 앱을 재시작하면 새 비밀번호가 적용되며 기존 로그인 세션은 만료됩니다.
- GitHub Actions에서 배포한다면 저장소 Secret `ADMIN_PASSWORD`를 배포 대상 런타임에도 전달해야 합니다. 저장소에 등록하는 것만으로 이미 실행 중인 컨테이너의 환경이 바뀌지는 않습니다.

기존 Kubernetes Secret의 값을 Deployment의 앱 컨테이너에 주입하는 예시입니다.

```yaml
env:
  - name: ADMIN_PASSWORD
    valueFrom:
      secretKeyRef:
        name: skala-dinner
        key: admin-password
  - name: DATABASE_URL
    valueFrom:
      secretKeyRef:
        name: skala-dinner
        key: database-url
```

## 기존 SQLite 명단 이전

기존 앱의 쓰기를 멈추고 SQLite 파일을 백업한 다음 대상 PostgreSQL의 접속 정보를 설정합니다. 아래 명령은 원본을 읽기 전용으로 열고 응답 키, 이름, 등록 시각을 한 트랜잭션으로 옮깁니다. 이미 존재하는 키는 건너뛰므로 다시 실행할 수 있습니다.

```sh
npm run migrate:sqlite -- /path/to/attendance.sqlite
```

## 테스트와 수정

- Chrome이 설치된 환경에서 `npm ci`와 `npm run build`를 실행한 뒤, `TEST_DATABASE_URL`에 테스트용 PostgreSQL 주소를 설정해 `npm test`를 실행합니다. 임시 브라우저 프로필과 전용 임시 스키마에서 동시 등록, 같은 이름 재제출, 같은 브라우저에서 다른 이름 등록, 기존 명단 보존, 총무의 개별 수정·삭제, 위조·만료된 요청 거부를 확인한 뒤 정리합니다.
- 행사 정보는 `src/main.js`의 `CONFIG`, 초대 문구는 `src/index.html`, 디자인은 `src/style.css`에서 수정합니다. 변경 후 `npm run build`로 `dist/`를 갱신하세요.
