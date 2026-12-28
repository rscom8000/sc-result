// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { memberKey } from '../js/store.js';

test('編集の許可：メールアドレスは空白を取り、半角の小文字でそろえる', () => {
  assert.equal(memberKey(' Taro.Y@Gmail.com '), 'taro.y@gmail.com');
  assert.equal(memberKey('ｈａｎａ＠ｇｍａｉｌ．ｃｏｍ'), 'hana@gmail.com');
});

test('編集の許可：メールアドレスでない入力は受け付けない', () => {
  for (const bad of ['', undefined, 'taro', 'taro@', '@gmail.com', 'taro@gmail', 'a b@gmail.com', 'a@b@gmail.com', 'a/b@gmail.com']) {
    assert.equal(memberKey(bad), '', String(bad));
  }
});
