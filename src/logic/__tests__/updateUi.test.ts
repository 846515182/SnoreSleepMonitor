import test from 'node:test';
import assert from 'node:assert/strict';

import { getInstallerReturnFeedback, getUpdatePresentation } from '../updateUi';

test('更新每个阶段展示正确标题、进度和可取消状态', () => {
  assert.deepEqual(getUpdatePresentation('preparing', 0.42), {
    title: '正在准备更新', showProgress: false, canCancel: true, percent: 42,
  });
  assert.deepEqual(getUpdatePresentation('downloading', 0.42), {
    title: '正在下载更新', showProgress: true, canCancel: true, percent: 42,
  });
  assert.deepEqual(getUpdatePresentation('verifying', 1), {
    title: '正在校验更新包', showProgress: false, canCancel: false, percent: 100,
  });
  assert.deepEqual(getUpdatePresentation('cleaning', 1), {
    title: '正在准备安装', showProgress: false, canCancel: false, percent: 100,
  });
  assert.deepEqual(getUpdatePresentation('installing', 1), {
    title: '正在打开系统安装器', showProgress: false, canCancel: false, percent: 100,
  });
});

test('下载进度限制在 0%–100%', () => {
  assert.equal(getUpdatePresentation('downloading', -0.1).percent, 0);
  assert.equal(getUpdatePresentation('downloading', 1.2).percent, 100);
});

test('系统安装器返回取消或其他状态时均不伪报安装成功', () => {
  const canceled = getInstallerReturnFeedback(0, 0);
  assert.match(canceled.title, /可能未完成/);
  assert.match(canceled.message, /重新检查更新并重试/);

  const returned = getInstallerReturnFeedback(-1, 0);
  assert.match(returned.title, /确认更新结果/);
  assert.match(returned.message, /重新打开应用后可确认版本/);
});
