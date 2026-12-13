export type UpdateStage = 'preparing' | 'downloading' | 'verifying' | 'cleaning' | 'installing';

export interface UpdatePresentation {
  title: string;
  showProgress: boolean;
  canCancel: boolean;
  percent: number;
}

/** 将真实更新阶段映射到界面语义；系统安装器由 Android 控制，本应用只负责唤起。 */
export function getUpdatePresentation(stage: UpdateStage, progress: number): UpdatePresentation {
  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  switch (stage) {
    case 'downloading':
      return { title: '正在下载更新', showProgress: true, canCancel: true, percent };
    case 'verifying':
      // 当前哈希计算不可中断；避免 UI 宣称可取消而仅作废任务代次。
      return { title: '正在校验更新包', showProgress: false, canCancel: false, percent };
    case 'cleaning':
      return { title: '正在准备安装', showProgress: false, canCancel: false, percent };
    case 'installing':
      return { title: '正在打开系统安装器', showProgress: false, canCancel: false, percent };
    case 'preparing':
    default:
      return { title: '正在准备更新', showProgress: false, canCancel: true, percent };
  }
}

export function getInstallerReturnFeedback(resultCode: number, canceledCode = 0) {
  if (resultCode === canceledCode) {
    return {
      title: '安装可能未完成',
      status: '系统安装器已返回；安装未确认完成',
      message: 'Android 系统安装器已返回取消状态。如仍是旧版本，请重新检查更新并重试。',
    };
  }
  return {
    title: '请确认更新结果',
    status: '系统安装器已返回；请确认更新结果',
    message: '系统安装器已返回。重新打开应用后可确认版本；如果仍是旧版本，请重新检查更新并重试。',
  };
}
