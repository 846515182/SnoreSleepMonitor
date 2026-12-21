import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * App/原生接线回归：这些行为依赖 React Native 运行时或原生工程，无法在 Node 单测里执行，
 * 用源码断言钉住关键接线，防止修一处漏一处。
 */
const root = path.join(__dirname, '..', '..', '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

test('详情页有「导出文字报告」入口，且报告不包含录音文件', () => {
  const app = read('App.tsx');
  assert.ok(app.includes('exportSessionReport'), '缺少报告导出函数');
  assert.ok(app.includes('导出文字报告'), '详情页缺少导出按钮');
  assert.ok(app.includes("Share.share({ title: fileName, message: report })"), '没有调用系统分享');
  assert.ok(
    app.includes('StorageAccessFramework.createFileAsync'),
    'Android 缺少保存到文件的实现'
  );
  assert.ok(
    app.includes('buildSessionReport(session)') &&
      app.includes('exportSessionReport(selectedSession)'),
    '导出内容没有使用纯逻辑生成'
  );
  assert.ok(app.includes('导出文字报告（只含统计与事件时间轴'), '隐私说明没有说明报告导出范围');
  assert.ok(app.includes('exportSessionReport(selectedSession)'), '详情页没有接入导出入口');
});

test('兼容录音器：构造参数展开平台选项并补齐原生必填项', () => {
  const compat = read('src/services/audioCompat.ts');
  assert.ok(compat.includes('buildNativeRecordingOptions'), '缺少平台选项展开函数');
  assert.ok(compat.includes("outputFormat: android.outputFormat ?? 'mpeg4'"), 'Android 默认输出格式缺失');
  assert.ok(compat.includes("audioEncoder: android.audioEncoder ?? 'aac'"), 'Android 默认编码器缺失');
  assert.ok(compat.includes("audioQuality: ios.audioQuality ?? 96"), 'iOS 默认 audioQuality 缺失');
  assert.ok(compat.includes('recorder.release()'), '录音器停止后没有释放原生资源');
});

test('expo-audio 启用后台录音，清单包含对应前台服务', () => {
  const appJson = JSON.parse(read('app.json'));
  const plugin = appJson.expo.plugins.find((p: unknown) =>
    Array.isArray(p) ? p[0] === 'expo-audio' : p === 'expo-audio'
  );
  assert.ok(Array.isArray(plugin), 'app.json 缺少 expo-audio 插件配置');
  assert.equal(plugin[1].enableBackgroundRecording, true, '未启用后台录音');
});

test('过期清理覆盖兼容模式录音目录', () => {
  const app = read('App.tsx');
  assert.ok(app.includes("docPath('Audio')"), '未清理 Android 兼容录音目录');
  assert.ok(app.includes("docPath('ExpoAudio')"), '未清理 iOS 兼容录音目录');
  assert.ok(app.includes("cachePath('Audio')"), '未清理旧版缓存兼容录音目录');
  assert.ok(app.includes("isCompatibilityDir && name.endsWith('.m4a')"), '兼容目录中的 m4a 没有参与过期清理');
});

test('原生停摆标记要在 windowId 去重之前检查', () => {
  const app = read('App.tsx');
  const stalled = app.indexOf('if (result.stalled === true');
  const accept = app.indexOf('if (!shouldAcceptNativeFrame(phase, windowId, lastWindowIdRef.current)) return;');
  assert.ok(stalled > 0, '缺少 stalled 检查');
  assert.ok(accept > 0, '缺少 windowId 去重');
  assert.ok(stalled < accept, 'stalled 检查在去重之后，线程停摆后没有新帧会永远检测不到');
  assert.ok(app.includes('setAudioStalled(true)'), '停摆没有界面提示状态');
  assert.ok(app.includes('录音可能已中断'), '监测中缺少停摆提示');
  assert.ok(
    app.includes('const latest = await AudioMeter.getLatestResult();'),
    '停止前没有复查最新快照'
  );
});

test('商店构建在清单层面移除联网与安装权限', () => {
  const config = read('app.config.js');
  assert.ok(config.includes("'android.permission.INTERNET'"), '商店版没有移除 INTERNET 权限');
  const workflow = read('.github/workflows/build-store-apk.yml');
  assert.ok(workflow.includes('android.permission.INTERNET'), '商店构建工作流没有校验 INTERNET 权限');
});

test('界面改版：首页有最近一晚入口，详情返回来源页，停止后直接看报告', () => {
  const app = read('App.tsx');
  assert.ok(app.includes('查看完整报告'), '首页缺少最近一晚的入口');
  assert.ok(app.includes('detailReturnScreenRef'), '详情页返回没有记录来源页');
  assert.ok(
    app.includes("detailReturnScreenRef.current = 'home';") &&
      app.includes("detailReturnScreenRef.current = 'history';"),
    '首页/历史进入详情没有分别设置返回目标'
  );
  assert.ok(
    app.includes('completedSessionId') && app.includes('const finished = sessionsRef.current.find'),
    '停止监测后没有跳到本次报告'
  );
  assert.ok(app.includes('本次监测还没有记录'), '首页没有空态说明');
  assert.ok(app.includes("isMonitoring && (\n      <View style={styles.volumeCard}>"), '实时音量待机时仍在占位');
});

test('界面组件：统计格用独立浅色块，风险标签用专用文字色', () => {
  const stat = read('src/components/StatCard.tsx');
  assert.ok(stat.includes('styles.statTile'), '统计格没有改用独立浅色块');
  const history = read('src/components/HistoryRow.tsx');
  assert.ok(history.includes('getApneaRiskTextColor'), '历史风险标签仍用填充色当文字色');
  const labels = read('src/utils/labels.ts');
  assert.ok(labels.includes('export function getApneaRiskTextColor'), '缺少风险文字色函数');
});

test('赞赏支持：设置页 GitHub 版有入口与弹层，商店版不展示', () => {
  const app = read('App.tsx');
  assert.ok(
    app.includes("require('./assets/sponsor/wechat-reward.png')"),
    '赞赏码图片没有打包进应用资源'
  );
  assert.ok(app.includes('title="赞赏支持"'), '设置页缺少赞赏支持区块');
  assert.ok(app.includes('查看赞赏码'), '设置页缺少查看赞赏码按钮');
  assert.ok(app.includes('isSponsorVisible'), '缺少赞赏弹层状态');
  assert.ok(app.includes('打开微信「扫一扫」'), '赞赏弹层缺少扫码说明');
  assert.ok(app.includes('赞赏完全自愿'), '赞赏说明缺少自愿声明');
  assert.ok(app.includes('source={SPONSOR_QR}'), '赞赏弹层没有展示赞赏码');

  // 赞赏入口与「应用更新」同在 !IS_STORE_BUILD 分支内：商店版纯离线，不展示赞赏
  const storeGuard = app.indexOf('{!IS_STORE_BUILD && (');
  const updateSection = app.indexOf('title="应用更新"');
  const sponsorSection = app.indexOf('title="赞赏支持"');
  assert.ok(storeGuard > 0 && updateSection > storeGuard && sponsorSection > updateSection,
    '赞赏支持没有放在 GitHub 版专属区块内');
  const storeClose = app.indexOf(')}', sponsorSection);
  assert.ok(storeClose > sponsorSection, '赞赏支持区块没有正常闭合');

  // 弹层二维码尺寸随屏幕收缩，320 宽窄屏不溢出
  assert.ok(app.includes('sponsorQrSize'), '赞赏码尺寸没有自适应窄屏');
  const styles = read('src/styles.ts');
  assert.ok(styles.includes('sponsorModal:'), '缺少赞赏弹层样式');
  assert.ok(styles.includes('sponsorQrWrap:'), '缺少赞赏码容器样式');
});

test('赞赏支持：README 展示横幅与说明，商店版口径一致', () => {
  const readme = read('README.md');
  assert.ok(readme.includes('## 赞赏支持'), 'README 缺少赞赏支持章节');
  assert.ok(readme.includes('assets/sponsor/readme-banner.png'), 'README 没有展示赞赏横幅');
  assert.ok(readme.includes('assets/sponsor/wechat-reward.png'), 'README 没有提供原码链接');
  assert.ok(readme.includes('完全自愿'), 'README 缺少自愿声明');
  assert.ok(readme.includes('小米商店版'), 'README 没有说明商店版不展示赞赏');
});

test('缓存清理遵守 protectedUris，录音目录不在缓存目录内', () => {
  const updater = read('src/services/updater.ts');
  assert.ok(updater.includes('isProtectedCacheEntry(itemUri, protectedUris)'), '清理缓存没有跳过受保护文件');
  assert.ok(updater.includes('if (!FileSystem.cacheDirectory) return;'), '清理范围应限制在 cacheDirectory');
  const app = read('App.tsx');
  assert.ok(app.includes('protectedUris: collectProtectedUris()'), '安装更新时没有传入录音保护列表');
  assert.ok(app.includes('cleanAppCache(undefined, collectProtectedUris())'), '手动清理缓存时没有传入录音保护列表');
});
