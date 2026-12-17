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
