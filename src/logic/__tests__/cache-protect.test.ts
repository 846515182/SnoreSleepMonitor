import test from 'node:test';
import assert from 'node:assert/strict';

import { isProtectedCacheEntry, normalizeFileUri } from '../cacheProtect';

test('normalizeFileUri 去掉 file://、解码百分号编码并折叠重复斜杠', () => {
  assert.equal(normalizeFileUri('file:///data/user/0/app/cache/a.wav'), '/data/user/0/app/cache/a.wav');
  assert.equal(normalizeFileUri('file:///data/user/0/app/cache/%E9%BC%BE%E5%A3%B0%201.wav'), '/data/user/0/app/cache/鼾声 1.wav');
  assert.equal(normalizeFileUri('file:////data//user/0/app/cache/a.wav'), '/data/user/0/app/cache/a.wav');
  assert.equal(normalizeFileUri(''), '');
});

test('受保护文件按归一化路径匹配，不会被缓存清理误删', () => {
  const protectedUris = [
    'file:///data/user/0/app/files/recordings/night.wav',
    'file:///data/user/0/app/files/clips/%E9%BC%BE%E5%A3%B0%201.wav',
  ];
  assert.equal(
    isProtectedCacheEntry('/data/user/0/app/files/recordings/night.wav', protectedUris),
    true,
    '缺少 file:// 前缀的路径也要命中'
  );
  assert.equal(
    isProtectedCacheEntry('file:///data/user/0/app/files/clips/鼾声 1.wav', protectedUris),
    true,
    '百分号编码差异不能让保护失效'
  );
  assert.equal(
    isProtectedCacheEntry('file:///data/user/0/app/cache/other.tmp', protectedUris),
    false
  );
  assert.equal(isProtectedCacheEntry('', protectedUris), false);
});
