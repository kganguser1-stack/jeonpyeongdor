# JEONPYEONG D'OR 2026 — 사이트 설치 안내

이 폴더는 GitHub Pages + Supabase로 운영하는 전평도르 사이트 패키지입니다. 화면은 과한 효과와 장식 대신 얇은 구분선, 차분한 타이포그래피, 제한된 색상으로 구성했습니다.

## 포함 파일

- `index.html` — 페이지 구조 및 모달
- `styles.css` — 아이보리·차콜 중심의 편집숍/시상식 느낌 디자인 및 반응형 레이아웃
- `app.js` — 후보자, 투표, 로그인, 결과, 관리자 기능
- `config.js` — Supabase 프로젝트 접속 정보 입력
- `supabase_schema.sql` — 테이블, 보안 정책, 투표 함수, 18개 부문 초기 데이터

## 1. Supabase 데이터베이스 설정

1. Supabase에서 프로젝트를 새로 만들거나 기존 프로젝트를 선택합니다.
2. 왼쪽 메뉴의 **SQL Editor**로 이동합니다.
3. `supabase_schema.sql` 파일의 내용을 전부 붙여 넣고 실행합니다.
4. Table Editor에서 `awards` 테이블에 18개 부문이 등록됐는지 확인합니다.

SQL은 다음 테이블을 생성합니다.

- `profiles`: 회원 프로필
- `awards`: 18개 시상 부문과 투표 공개 설정
- `nominees`: 부문별 후보자
- `votes`: 투표 기록
- `admins`: 관리자 권한
- `winners`: 최종 수상자 기록

## 2. Supabase 접속 정보 입력

1. Supabase의 **Project Settings → API**에서 Project URL과 publishable key(구 프로젝트의 anon key)를 확인합니다.
2. `config.js`를 열고 아래 두 값을 입력합니다.

```js
window.JD_CONFIG = {
  SUPABASE_URL: "https://프로젝트ID.supabase.co",
  SUPABASE_ANON_KEY: "공개용 publishable 또는 anon 키"
};
```

**service_role 또는 secret key는 절대로 `config.js`에 입력하지 마세요.** 이 파일은 GitHub Pages에서 누구나 내려받을 수 있습니다. 브라우저에는 공개용 키만 넣고, 접근 제한은 SQL의 RLS 정책으로 처리합니다.

## 3. 이메일 인증 주소 설정

1. Supabase **Authentication → URL Configuration**으로 이동합니다.
2. Site URL에 실제 GitHub Pages 주소를 설정합니다. 예: `https://계정명.github.io/저장소명/`
3. Redirect URLs에도 같은 주소를 추가합니다.
4. Authentication 설정에서 이메일 인증(Email confirmations)을 켜 두는 것을 권장합니다.

회원가입 후 인증 메일을 확인해야 로그인할 수 있도록 구성되어 있습니다. 테스트할 때는 스팸함도 확인하세요.

## 4. 최초 관리자 지정

1. 사이트 주소로 접속해 관리자 계정으로 쓸 이메일을 회원가입합니다.
2. 인증 메일을 확인하고 해당 계정으로 로그인합니다.
3. Supabase **SQL Editor**에서 아래 SQL의 이메일 주소를 본인 계정으로 바꿔 실행합니다.

```sql
insert into public.admins (user_id, role)
select id, 'super_admin'
from auth.users
where email = '본인_이메일@example.com'
on conflict (user_id) do update set role = excluded.role;
```

4. 사이트를 새로고침하면 상단에 `ADMIN` 버튼이 표시됩니다.

관리자 권한은 `admins` 테이블로 판정합니다. 사이트의 HTML이나 JavaScript에서 관리자 여부를 지정하지 마세요.

## 5. GitHub Pages 배포

1. GitHub에서 새 저장소를 만들거나 전평도르용 저장소를 엽니다.
2. 이 폴더 안의 파일을 저장소 최상위(root)에 업로드합니다. `index.html`이 저장소 첫 화면에 있어야 합니다.
3. GitHub 저장소의 **Settings → Pages**로 이동합니다.
4. Build and deployment에서 `Deploy from a branch`를 선택하고 `main` / `/(root)`를 지정합니다.
5. 배포가 완료되면 표시되는 GitHub Pages 주소로 접속합니다.

## 6. 후보자 등록과 투표 운영

1. 관리자 계정으로 사이트에 로그인하고 `ADMIN`으로 이동합니다.
2. 후보자 등록 폼에서 시상 부문, 이름, 별칭, 소개, 사진을 입력합니다.
3. 후보자 사진은 5MB 이하의 JPG, PNG, WebP 파일을 사용할 수 있습니다. 사진을 게시하기 전에 당사자의 동의를 받으세요.
4. 해당 부문의 `투표` 체크박스를 켜면 회원 투표가 열립니다.
5. 투표 기간이 끝나면 `투표`를 끄고, 결과 확인 후 `결과`를 켜서 순위를 공개합니다.
6. 최종 수상자는 관리자 페이지의 `최종 수상자 등록`에서 등록할 수 있습니다.

## 중복 투표 방지 방식

- 로그인한 Supabase Auth 사용자 ID를 투표자 ID로 사용합니다.
- `votes` 테이블에 `UNIQUE (user_id, award_id)` 제약을 적용합니다.
- 브라우저는 직접 투표 기록을 INSERT/UPDATE/DELETE 할 수 없습니다.
- 투표는 `cast_vote()` 데이터베이스 함수로만 접수합니다.
- 함수는 로그인 여부, 투표 기간, 부문 상태, 후보자 소속 부문을 확인합니다.

따라서 한 계정은 각 부문에 한 번씩 투표할 수 있고, 다른 부문 투표는 계속할 수 있습니다. 단, 이메일 인증은 계정 확인 수단이지 학생 신분 자체를 완벽하게 증명하는 수단은 아닙니다. 실제 참가자만 투표해야 하는 행사라면 선정위원회가 참가자 명단을 대조하는 별도 승인 절차를 운영하세요.

## 테스트 체크리스트

- [ ] 비로그인 상태에서 후보자와 시상 부문을 볼 수 있는가?
- [ ] 회원가입 후 인증 메일을 받고 로그인할 수 있는가?
- [ ] 관리자는 후보자를 등록하고 사진을 업로드할 수 있는가?
- [ ] 투표가 열리지 않은 부문에서는 투표할 수 없는가?
- [ ] 한 계정이 같은 부문에 두 번 투표할 수 없는가?
- [ ] 한 계정이 서로 다른 부문에는 각각 투표할 수 있는가?
- [ ] 결과 공개 전에는 일반 회원에게 득표 결과가 보이지 않는가?
- [ ] 결과 공개 후 순위 페이지에 득표 결과가 표시되는가?
- [ ] 관리자만 후보자·투표 설정·수상 기록을 변경할 수 있는가?

## 참고 및 제한

- 이 패키지는 사이트 파일과 데이터베이스 초기 SQL을 제공하며, 실제 Supabase 프로젝트 연결과 GitHub Pages 배포는 운영자 계정에서 설정해야 합니다.
- Supabase 이메일 발송량과 인증 메일 도달률은 프로젝트 설정 및 공급자 제한의 영향을 받습니다.
- 운영 전 실제 주소에서 회원가입, 로그인, 투표, 중복 투표, 관리자 권한을 테스트하세요.
- 투표 기록을 수동으로 수정하거나 삭제하지 마세요. 분쟁 대응이 필요하면 원본 데이터를 백업한 뒤 선정위원회가 처리해야 합니다.


### 폰트 변경
- 한글: Pretendard Variable
- 영문/숫자: Manrope
- 기존 Noto Serif KR의 과한 명조 느낌을 제거하고, 제목과 본문을 일관된 현대적인 고딕체로 통일했습니다.
