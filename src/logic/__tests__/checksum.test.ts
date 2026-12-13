import test from 'node:test';
import assert from 'node:assert/strict';

import { parseChecksumHashes } from '../checksum';

const APK_HASH = 'a'.repeat(64);
const OTHER_HASH = 'b'.repeat(64);

test('sha256sum 普通和 GNU 星号条目均按 APK basename 精确命中', () => {
  assert.deepEqual(parseChecksumHashes(`${APK_HASH}  app-release.apk`, 'app-release.apk'), [APK_HASH]);
  assert.deepEqual(parseChecksumHashes(`${APK_HASH} *builds/app-release.apk`, 'app-release.apk'), [APK_HASH]);
  assert.deepEqual(parseChecksumHashes(`${APK_HASH}  builds\\app-release.apk`, 'app-release.apk'), [APK_HASH]);
});

test('只有其他命名文件的摘要时拒绝，不回退到任意哈希', () => {
  assert.deepEqual(parseChecksumHashes(`${OTHER_HASH}  other.apk`, 'app-release.apk'), []);
});

test('多文件清单只返回目标 APK 摘要，不接受无关文件哈希', () => {
  const manifest = `${OTHER_HASH}  other.apk\n${APK_HASH}  app-release.apk\n`;
  assert.deepEqual(parseChecksumHashes(manifest, 'app-release.apk'), [APK_HASH]);
  assert.deepEqual(parseChecksumHashes(manifest, 'missing.apk'), []);
});

test('仅有一个裸 SHA-256 摘要时兼容；多条裸摘要拒绝', () => {
  assert.deepEqual(parseChecksumHashes(`${APK_HASH}\n`, 'app-release.apk'), [APK_HASH]);
  assert.deepEqual(parseChecksumHashes(`${APK_HASH}\n${OTHER_HASH}\n`, 'app-release.apk'), []);
});

test('不匹配目标名的近似文件名不视作命中', () => {
  assert.deepEqual(parseChecksumHashes(`${APK_HASH}  old-app-release.apk`, 'app-release.apk'), []);
});
