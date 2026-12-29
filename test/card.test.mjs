// 実行: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { nameParts, splitInfo } from '../js/card.js';

test('チーム名は、切りのよい所だけで分ける', () => {
  for (const [name, parts] of [
    ['TEAMリフレSC B', 'TEAM|リフレSC\u00a0B'], ['FCアビリスタ M', 'FC|アビリスタ\u00a0M'], ['NEOS FC', 'NEOS\u00a0FC'], ['大谷北FC', '大谷北FC'],
    ['川崎フロンターレU-12', '川崎|フロンターレU-\u206012'], ['ジュニアユースサッカークラブ', 'ジュニアユース|サッカークラブ'], ['横浜F・マリノス', '横浜F・|マリノス'], ['', ''],
  ]) assert.equal(nameParts(name).join('|'), parts);
  assert.deepEqual(nameParts(undefined), []);
});

test('決勝の試合の説明を、トーナメント名と分ける', () => {
  assert.deepEqual(splitInfo('順位別トーナメント 試合1 4位決定戦'), ['順位別トーナメント', '試合1 4位決定戦']);
  assert.deepEqual(splitInfo('1位 リーグ 試合12'), ['1位 リーグ', '試合12']);
  for (const text of ['試合1', 'Aリーグ', '']) assert.equal(splitInfo(text), null);
});
