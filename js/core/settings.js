// 설정: settings 표에 { id: 키, value } 로 저장. 값이 없으면 기본값을 쓴다.
import { DEFAULT_BYTE_RULE } from './bytes.js';

export const DEFAULT_SETTINGS = {
  byteRule: { ...DEFAULT_BYTE_RULE },
  byteLimits: { setuk: 1500, club: 1500, homeroom: 1500 },
  // 「내 몫」 한도: 과목별. 0 이면 쓰지 않음
  myShare: { 기술1: 0, 가정1: 0, 기술2: 0, 가정2: 0 },
  aiModel: '',            // 4-3: 코드에 고정하지 않고 설정에서 입력
  aiNoticeSeen: false,
  keywordChips: ['성실', '배려', '책임감', '리더십', '자기주도성', '협력', '창의성', '끈기', '공감', '정직'],
  copyMode: 'lines',      // lines | numbered
};

export function getSetting(store, key) {
  const row = store.get('settings', key);
  return row ? row.value : structuredClone(DEFAULT_SETTINGS[key]);
}

export function setSetting(store, key, value) {
  store.put('settings', { id: key, value });
}
