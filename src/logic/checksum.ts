function basename(path: string): string {
  return path.split(/[\\/]/).pop() ?? '';
}

/**
 * 从 sha256sum 清单中提取目标 APK 的摘要。
 * 命名条目只接受 basename 精确匹配；仅当清单没有任何命名条目且恰有一个裸摘要时，
 * 才兼容只含单个摘要的 .sha256 文件。多条裸摘要无法确定归属，故拒绝。
 */
export function parseChecksumHashes(text: string, targetFileName: string): string[] {
  const target = basename(targetFileName.trim());
  if (!target) return [];

  const namedMatches: string[] = [];
  const bareHashes: string[] = [];
  let hasNamedEntry = false;

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = trimmed.match(/^([a-fA-F0-9]{64})(?:\s+\*?(.+?))?$/);
    if (!match) continue;

    const hash = match[1].toLowerCase();
    const declaredName = match[2]?.trim();
    if (!declaredName) {
      bareHashes.push(hash);
      continue;
    }

    hasNamedEntry = true;
    if (basename(declaredName) === target) namedMatches.push(hash);
  }

  if (hasNamedEntry) return [...new Set(namedMatches)];
  return bareHashes.length === 1 ? [bareHashes[0]] : [];
}
