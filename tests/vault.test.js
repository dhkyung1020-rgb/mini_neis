import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sealLinkKey, openLinkKey, isSealed } from '../js/core/vault.js';

test('비밀번호로 잠그고 같은 비밀번호로만 풀린다', async () => {
  const sealed = await sealLinkKey('link-key-abc123', 'secret12');
  assert.ok(isSealed(sealed));
  assert.ok(!sealed.includes('link-key-abc123'));
  assert.equal(await openLinkKey(sealed, 'secret12'), 'link-key-abc123');
  assert.equal(await openLinkKey(sealed, 'wrong-pw'), null);
});

test('같은 키도 매번 다르게 잠긴다 (솔트·IV 무작위)', async () => {
  const a = await sealLinkKey('k', 'pw1234');
  const b = await sealLinkKey('k', 'pw1234');
  assert.notEqual(a, b);
});

test('빈 값과 예전 평문 값', async () => {
  assert.equal(await sealLinkKey('', 'pw1234'), '');
  assert.equal(await openLinkKey('', 'pw1234'), '');
  assert.equal(await openLinkKey('plain-old-key', 'pw1234'), 'plain-old-key');
});
