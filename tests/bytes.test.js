import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countBytes, byteLevel } from '../js/core/bytes.js';

test('한글 3, 영문·숫자·공백 1, 줄바꿈 2', () => {
  assert.equal(countBytes(''), 0);
  assert.equal(countBytes('가'), 3);
  assert.equal(countBytes('a1 .'), 4);
  assert.equal(countBytes('가\n나'), 8);
  assert.equal(countBytes('가\r\n나'), 8);
  assert.equal(countBytes('·'), 3); // 가운뎃점은 다국어 문자
});

test('규칙을 바꿀 수 있음', () => {
  assert.equal(countBytes('가a\n', { multi: 2, ascii: 1, newline: 1 }), 4);
});

test('게이지 단계', () => {
  assert.equal(byteLevel(1350, 1500), 'ok');
  assert.equal(byteLevel(1351, 1500), 'warn');
  assert.equal(byteLevel(1500, 1500), 'warn');
  assert.equal(byteLevel(1501, 1500), 'over');
});
