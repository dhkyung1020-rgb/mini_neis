// 데이터 표 목록과 구조 버전.
// 구조가 바뀌면 SCHEMA_VERSION 을 올리고 migrate.js 와 개인 스크립트(.gs)에 옮기는 규칙을 추가한다.
export const SCHEMA_VERSION = 1;

/** 학년도와 상관없이 늘 불러오는 표 */
export const GLOBAL_TABLES = ['settings', 'my_library'];

/** 모든 행에 year 열이 있는 표 (학년도별로 나눠 불러옴) */
export const YEAR_TABLES = [
  'bank_units', 'bank_activities', 'bank_sentences',
  'assignments', 'setuk_records',
  'clubs', 'club_activities', 'club_templates', 'club_records',
  'homeroom', 'homeroom_records',
];

export const TABLES = [...GLOBAL_TABLES, ...YEAR_TABLES];

export const SUBJECTS = ['기술1', '가정1', '기술2', '가정2'];
export const LEVELS = ['A', 'B', 'C'];
export const SEMESTERS = [1, 2];

/** 3월 이전이면 아직 지난 학년도 */
export function currentSchoolYear(now = new Date()) {
  return now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear();
}
