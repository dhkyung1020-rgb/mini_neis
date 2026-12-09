# 아주 나이스 — 생활기록부 작성·보관

교과와 상관없이 쓸 수 있는 생활기록부(교과 세특·동아리·행발) 작성·보관 웹앱입니다.
빌드 도구 없이 HTML/CSS/JavaScript(ES 모듈)로 만들어서, GitHub Pages에 올리면 바로 배포됩니다.

> 지금은 **3단계(과목 세특)**와 표지·로그인(주소록 스크립트)까지 만들었어요. 데이터는 브라우저 저장소(체험 모드)에 저장됩니다.
> 주소록 스크립트를 배포하기 전에는 **체험 모드**로 동작해요(계정과 기록이 그 컴퓨터 브라우저에만 저장).
> 주소록 준비 방법은 [gas/addressbook/README.md](gas/addressbook/README.md)에 있어요.
> 전체 계획은 [docs/PLAN.md](docs/PLAN.md)에 있어요.

## 내 컴퓨터에서 열어 보기

ES 모듈이라 파일을 더블클릭하면 열리지 않아요. 아래처럼 간단한 서버로 여세요.

```bash
python3 -m http.server 8000
```

그다음 브라우저에서 <http://localhost:8000> 을 엽니다.

## 테스트

```bash
npm test
```

## 폴더

- `index.html`: 앱 화면
- `assets/css`: 화면 디자인 (밝게·어둡게)
- `js/core`: 저장, 바이트 계산 같은 화면과 무관한 로직
- `js/ui`: 공통 화면 부품
- `js/features`: 탭별 화면
- `js/config.js`: 주소록 주소(관리자가 한 번 입력)
- `gas/addressbook`: 주소록 Apps Script (가입·로그인·공용 보관함)
- `gas/personal`: 개인 스크립트 템플릿 — 6단계
- `tests/`: 단위 테스트
