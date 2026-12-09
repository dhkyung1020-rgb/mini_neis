# 아주 나이스 구현 계획

## 구조
- 정적 앱(GitHub Pages) → ① 주소록 Apps Script(관리자 소유) / ② 개인 Apps Script(교사마다 사본)
- 모든 요청은 `POST`, `Content-Type: text/plain`, 본문은 JSON 문자열 (preflight 없음)
- 앱 안에서는 저장소 어댑터 하나로 통일: `adapter-mock.js`(체험 모드), `adapter-remote.js`(Apps Script)
- 바뀐 행만 모아 1.5초 디바운스 후 `upsert(table, rows)`. 실패하면 1·3·8초 간격으로 다시 시도하고, 그래도 실패하면 30초 뒤 자동으로 다시 시도
- 저장 상태: 저장됨 / 저장 대기 / 저장 중 / 실패(다시 시도 버튼)

## 개인 시트 표 (모든 행에 id, updatedAt)
| 표 | 열 |
|---|---|
| _meta | key, value (schemaVersion) |
| settings | id(키), value(JSON) |
| bank_units | id, year, subject, name, order |
| bank_activities | id, year, unitId, name, order, semester(1/2/0=공통) |
| bank_sentences | id, year, activityId, level, text, order |
| assignments | id, year, semester, subject, grade, classNo, numFrom, numTo |
| setuk_records | id, year, semester, subject, grade, classNo, num, picks(JSON), finalText, edited, unwritten, copied |
| clubs / club_activities / club_templates | id, year, (clubId / activityId), name·text, order |
| club_records | id, year, clubId, grade, classNo, num, picks, memo, finalText, edited, unwritten, copied |
| homeroom | id, year, grade, classNo |
| homeroom_records | id, year, homeroomId, num, status, statusDate, keywords, memo, finalText, copied |
| my_library | id, category, subject, unit, activity, level, text, tags |

## 주소록 시트
- users: userId, salt, pwHash, scriptUrl, linkKey, createdAt
- public_library: id, category, subject, unit, activity, level, text, authorId, createdAt
- Script Properties: SHARED_PASSWORD(0707), TOKEN_SECRET

## 기본으로 정한 것 (바꾸고 싶으면 알려 주세요)
1. 수업활동마다 학기(1/2/공통)를 붙임
2. 문장 은행은 학년도별로 따로 두고 「작년 문장 가져오기」로 복사
3. 동아리 중복 비교 범위: 같은 학년도, 같은 동아리
4. 동아리에도 「미작성」 있음. 행발은 전출 학생만 제외
5. Gemini 키: 앱 설정에서 한 번 입력하면 개인 스크립트에 저장하고 다시는 돌려주지 않음. 편집기에서 직접 넣는 방법도 안내
6. 공용 보관함: 로그인할 때 주소록이 서명 토큰(6시간)을 발급해서 올린 사람을 확인
7. 비밀번호 분실: 관리자가 주소록 편집기에서 `resetPassword('아이디')` 실행
8. 30분 동안 아무 입력이 없으면 자동 로그아웃 (먼저 저장)
9. 과목: 교과와 상관없이 선생님이 직접 추가·이름 변경·색·순서 지정 (설정 → 과목)
10. 글꼴: 본문 Pretendard, 로고 「나이스」만 Black Han Sans(필요한 글자만 내려받음)
11. 학년도: 2025년부터 올해+1년까지

## 단계
1. 계획 ✅
2. 뼈대와 테마, mock 저장 ✅
3. 세특: 문장 은행, 담당 반, 작성 표, 조합, 중복 경고, 복사 ✅
4. 바이트 계산, 자동 검사
5. 동아리, 담임(행발)
6. 개인 스크립트, 원격 연결, 자동 저장, 백업
7. 주소록: 0707, 가입·로그인 ✅(표지와 함께 앞당김), 공용 보관함 화면
8. NEIS 엑셀
9. Gemini
10. 설정 안내 페이지, README

## 디자인 컨셉 (변경)
「정돈된 작업 화면」 · 이름: 아주 나이스: 흰 카드 + 옅은 회색 바탕 + 1px 실선, 탭마다 강조색 하나(세특 파랑·동아리 황토·행발 주황).
성취수준은 동그라미 배지, 바이트 게이지는 얇은 막대. 다크 모드는 짙은 회청색. 표지(로그인) 화면: 왼쪽 소개, 오른쪽 로그인 카드.


## 진행 상황 (2026-12)

1~10단계 모두 완료. 남은 일: NEIS 업로드 양식·교과서 목차를 받으면 엑셀 열 찾기 규칙과 예시 문장 은행을 맞춰 다듬기.
