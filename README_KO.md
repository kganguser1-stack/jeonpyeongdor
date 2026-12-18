# 전평도르 관리자·로그인 준비 패키지

## 포함된 기능
- Supabase 이메일/비밀번호 회원가입 및 로그인
- 회원가입 시 이름과 닉네임 저장
- 이메일 인증 안내
- 비밀번호 재설정 메일 요청
- 관리자 전용 페이지 접근 확인(RPC + RLS)
- 후보자 등록/수정/비공개 및 사진 업로드
- 부문별 투표 개시/종료 스위치와 결과 공개 스위치
- 수상자 등록
- 관리자 대시보드의 회원 수, 총 투표 수, 최근 가입 회원 표시

## 설치 순서
1. GitHub 저장소를 백업하거나 새 브랜치를 만듭니다.
2. 이 패키지의 `index.html`, `app.js`, `styles.css`를 저장소의 같은 파일과 교체합니다.
3. 기존 `config.js`의 실제 Supabase URL과 publishable/anon key를 유지합니다. 값이 비어 있다면 프로젝트 설정에서 발급받은 공개용 키만 입력합니다. `service_role` 또는 secret key는 절대 넣지 않습니다.
4. Supabase SQL Editor에서 기존 프로젝트에 이미 `supabase_schema.sql`을 실행했다면 다시 실행하지 않아도 됩니다. 아직 실행하지 않았다면 파일 전체를 한 번 실행합니다.
5. Supabase Authentication → URL Configuration에서 Site URL과 Redirect URLs에 GitHub Pages 주소를 등록합니다.
6. Authentication → Providers에서 Email 로그인을 활성화하고 이메일 인증을 켭니다.
7. 사이트에서 관리자 계정으로 회원가입하고 인증 메일을 확인합니다.
8. 아래 관리자 지정 SQL에서 이메일 주소를 실제 관리자 이메일로 바꾸어 SQL Editor에서 실행합니다.
9. 사이트에서 로그아웃 후 다시 로그인하거나 새로고침하면 ADMIN 버튼이 표시됩니다.

## 최초 관리자 지정 SQL
```sql
insert into public.admins (user_id, role)
select id, 'super_admin'
from auth.users
where lower(email) = lower('관리자이메일@example.com')
on conflict (user_id) do update set role = excluded.role;
```

## 관리자 권한 구조
- 일반 회원은 본인 프로필과 본인 투표 기록만 읽을 수 있습니다.
- 관리자 여부는 `public.is_current_user_admin()` 서버 함수로 확인합니다.
- 후보자/시상 부문/수상자 변경은 데이터베이스 RLS 정책으로 관리자만 가능합니다.
- 투표는 `cast_vote` RPC를 통해서만 저장되며 `(user_id, award_id)` 고유 제약으로 중복을 차단합니다.
- 브라우저의 HTML/JS에서 관리자 권한을 부여하지 않습니다.

## 비밀번호 재설정
로그인 창에서 이메일을 입력한 뒤 '비밀번호를 잊으셨나요?'를 누르면 Supabase 재설정 메일이 발송됩니다. 이메일 링크의 리디렉션 주소가 Supabase URL Configuration에 등록되어 있어야 합니다.

## 주의
- 이 패키지에는 실제 Supabase 접속 키가 포함되어 있지 않습니다. `config.js`는 기존 프로젝트의 설정 파일을 유지하세요.
- 관리자 페이지에서 회원 비밀번호를 열람하거나 변경하는 기능은 제공하지 않습니다. 비밀번호 재설정은 본인 이메일을 통해 진행합니다.
- 회원 목록은 개인정보 최소화를 위해 이름/닉네임/가입일만 표시합니다.


## 관리자 페이지 주소
- 홈페이지 안에서 상단 메뉴의 **관리자**를 누르거나 `https://계정명.github.io/저장소명/#admin`으로 접속합니다.
- 별도 주소가 편하면 `https://계정명.github.io/저장소명/admin.html`을 사용할 수 있습니다. 이 주소는 메인 앱의 관리자 화면으로 이동합니다.
- 로그인하지 않은 사용자는 로그인 안내가 표시되고, 일반 회원은 권한 없음 안내가 표시됩니다. 실제 관리자 기능은 Supabase 관리자 권한과 RLS 정책으로 보호됩니다.
