// 설정: settings 표에 { id: 키, value } 로 저장. 값이 없으면 기본값을 쓴다.
import { DEFAULT_BYTE_RULE } from './bytes.js';
import { DEFAULT_TYPOS, DEFAULT_BANNED } from './lint.js';

export const DEFAULT_SETTINGS = {
  byteRule: { ...DEFAULT_BYTE_RULE },
  byteLimits: { setuk: 1500, club: 1500, homeroom: 1500 },
  // 「내 몫」 한도: 과목별. 0 이면 쓰지 않음
  myShare: {},             // 과목 id → 바이트, 0 이면 쓰지 않음
  subjects: [],            // [{ id, name, color }] 과목은 선생님이 직접 정함
  aiProvider: 'auto',     // auto | shared | claude | gemini (auto: 공용 AI가 있으면 공용, 없으면 개인 스크립트)
  aiModel: '',            // 4-3: 코드에 고정하지 않고 설정에서 입력
  aiNoticeSeen: false,
  keywordChips: ['성실', '배려', '책임감', '리더십', '자기주도성', '협력', '창의성', '끈기', '공감', '정직'],
  copyMode: 'lines',      // lines | numbered
  lintTypos: DEFAULT_TYPOS,   // [[틀린말, 바른말]]
  lintBanned: DEFAULT_BANNED, // [[단어, 안내]]
  lintStyle: true,            // 문체(~함) 검사
};

export function getSetting(store, key) {
  const row = store.get('settings', key);
  return row ? row.value : structuredClone(DEFAULT_SETTINGS[key]);
}

export function setSetting(store, key, value) {
  store.put('settings', { id: key, value });
}
