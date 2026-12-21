/**
 * 缓存清理保护名单的 URI 归一化 —— 纯逻辑，可单元测试。
 *
 * 录音 / 裁剪片段在 filesDir 下，本来就不在 cacheDirectory 里；但清理逻辑仍按
 * `protectedUris` 做兜底保护。expo-file-system 在不同平台/版本上可能返回
 * `file://` 前缀、百分号编码（空格、中文）或重复斜杠，直接用字符串相等比较
 * 会漏判，导致本该保留的文件被误删。
 */

/** 归一化文件 URI：去掉 file:// 前缀、解码百分号编码、折叠重复斜杠 */
export function normalizeFileUri(uri: string): string {
  if (!uri) return '';
  let path = uri.trim();
  if (path.startsWith('file://')) path = path.slice('file://'.length);
  try {
    path = decodeURIComponent(path);
  } catch {
    // 非法百分号序列：保留原样，仍可做前缀/精确比较
  }
  return path.replace(/\/{2,}/g, '/');
}

/** 待删除的缓存项是否在受保护名单内（按归一化后的路径比较） */
export function isProtectedCacheEntry(
  itemUri: string,
  protectedUris: readonly string[]
): boolean {
  const target = normalizeFileUri(itemUri);
  if (!target) return false;
  return protectedUris.some((uri) => normalizeFileUri(uri) === target);
}
