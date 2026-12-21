# SnoreSleepMonitor 睡眠监测

一款 Android 睡眠声音监测应用（Expo / React Native）：整夜录音，设备端 YAMNet 模型实时识别**打鼾、磨牙、梦话、翻身**，并基于「连续无声时长」筛查**疑似呼吸暂停**，生成每晚的睡眠报告。

## 功能

- 🎙️ 录音（原生模块 16kHz WAV，设备端处理，音频不出手机；原生不可用时降级为 m4a）：默认只保存**有声音的片段**（鼾声、梦话、磨牙、翻身），没声音的部分不落盘；也可选择保留整晚原始录音
- 🧠 YAMNet TFLite 模型本地推理，实时分类打鼾 / 磨牙 / 梦话 / 翻身 / 异常呼吸音
- 🛏️ 翻身（床体噪声）单独成类：床架吱呀、被褥摩擦、身体落床的闷响都能记到并回放；
  它属于正常睡眠行为，**不计入睡眠质量评分**（正常人整晚翻身 20–40 次，算进评分会让分数永远失真）
- 🗣️ 梦话按「至少 2 帧（约 1 秒）」起记：真实梦话常常只有一两句，不会被最小 1.5 秒的门槛漏掉
- 😴 呼吸暂停筛查：连续无声 ≥10 秒（可调 10–30 秒）后由**呼吸类声音**收口才记为一次疑似暂停，
  并带上限 60 秒与 5 分钟呼吸上下文两道约束，杜绝“整晚安静 + 闹钟 = 假暂停”
- 📊 睡眠质量评分、鼾声强度分级（轻/中/重）、疑似暂停风险分级（AHI 简化版）
- ▶️ 录音回放，点击事件可直接跳转播放对应时间点
- 📄 本地文字报告导出：详情页可生成文字版睡眠报告并分享或保存到文件；报告只含统计与事件时间轴，不包含录音文件
- 🔋 Android 前台服务 + PARTIAL_WAKE_LOCK，尽力维持息屏录音；Android 系统或厂商仍可能回收进程、限制后台活动
- 💾 监测期间周期性写入快照：应用被杀 / 重启后尝试恢复已记录的数据并标记中断，**不会自动恢复录音**
- 🌙 明 / 暗双主题（跟随系统 / 浅色 / 深色），夜间不刺眼
- 🛡️ 首次启动先展示隐私说明，用户同意后才可能请求麦克风权限
- 🔄 应用内检查更新（GitHub Releases），下载地址白名单 + 大小校验 + SHA-256 校验；哈希不匹配直接拒绝安装，系统签名校验由 Android 安装器完成

## 赞赏支持

[![微信赞赏码：看流年](assets/sponsor/readme-banner.png)](assets/sponsor/wechat-reward.png)

静夜睡眠记录**完全免费、完全离线**，没有会员，也没有广告。如果它帮你睡得安心了一点，
可以打开微信「扫一扫」识别上方赞赏码，请作者喝杯咖啡。

- 赞赏**完全自愿**，不解锁任何功能，也不影响后续更新；
- 赞赏码只用于接受个人心意，不提供付费服务或发票；
- 也可以直接给项目点个 Star，这同样是最好的支持。

> 微信赞赏码：看流年。App 的 GitHub 版「设置 → 赞赏支持」里也内置了同一张码；
> 小米商店版为纯离线版本，不展示赞赏入口。

## 隐私

所有录音与分析均在手机本地完成，**不上传任何音频或数据**。录音文件保留 3 天后自动清理，
历史记录只保存在本机。详见 [PRIVACY.md](PRIVACY.md)。

> ⚠️ 本应用的呼吸暂停筛查基于麦克风无声时长估算，仅供参考，**不构成医疗诊断**。
> 如有疑虑请就医进行专业睡眠监测（多导睡眠图）。

> ⚠️ 后台采集受 Android 版本、权限、设备厂商省电策略及系统资源影响，前台服务不能保证进程永不被回收。兼容模式只检测音量，后台持续运行无法保证；请以应用内监测状态与中断提示为准。

## 开发

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # 编译纯逻辑层并跑 node --test 单元测试
npm start           # expo start
```

测试栈刻意只用 `tsc` + Node 内置 `node --test`：不引入 jest/eslint，避免 lockfile 抖动。

## 版本号（三处必须同步）

`package.json` 的 `version` 是版本比较与 App 内显示（`expo-constants`）的唯一来源；`app.json`
的 `expo.version` 与 `package-lock.json` 的 `version` 必须与它保持一致。`build-apk.yml` 会同时校验：

- `tag == "v" + package.json.version`
- `app.json.expo.version == package.json.version`

任一不一致都会直接构建失败。Android `versionCode` 由 `app.config.js` 按
`major*10000 + minor*100 + patch` 推导，无需手改。

## 构建与发布

签名材料**不在仓库里**，构建前需在仓库
`Settings → Secrets and variables → Actions` 配置（详见 [SECURITY.md](SECURITY.md)）：

| Secret | 说明 |
| --- | --- |
| `RELEASE_KEYSTORE_BASE64` | `base64 -w0 release.keystore` |
| `RELEASE_KEYSTORE_PASSWORD` | 密码 |
| `RELEASE_KEY_ALIAS` | 别名（如 `snoresleep`） |
| `RELEASE_KEY_PASSWORD` | 与 `RELEASE_KEYSTORE_PASSWORD` 相同（PKCS12 不支持独立 keypass） |

本地构建（仅用于验证，**产物不可直接分发**）：

```bash
npm ci
npx expo prebuild --platform android
# 必须提供正式签名材料，否则 assembleRelease 由签名护栏直接失败：
#   android/app/release.keystore
#   RELEASE_STORE_PASSWORD / RELEASE_KEY_ALIAS / RELEASE_KEY_PASSWORD
cd android && ./gradlew assembleRelease
```

本地构建使用自己的 keystore，证书与官方发布包不一致：既不能覆盖安装官方版本，
也不应作为分发渠道。`plugins/withReleaseSigning.js` 会在 prebuild 时写入护栏，
缺少签名材料时不会静默产出 debug 签名包。

发布：改版本 → 更新 CHANGELOG → 打 `vX.Y.Z` tag 并推送，
`build-apk.yml` 会校验 tag 与 `package.json` 一致、跑测试、构建并创建 GitHub Release
（附 APK + `SHA256SUMS`）。推 `main` 只跑 `ci.yml`（typecheck + 测试），不会产生 Release。
完整流程见 [docs/RELEASE.md](docs/RELEASE.md)。

## 项目结构

- `App.tsx` — 页面与流程编排（业务规则已下沉到 `src/logic`）
- `src/logic/` — 纯逻辑：呼吸暂停状态机、事件分类、会话汇总、评分、版本比较
- `src/logic/__tests__/` — 单元测试（`node --test`）
- `src/theme.ts`、`src/styles.ts` — 明 / 暗设计 token 与样式工厂
- `src/utils/` — 展示层格式化与文案/语义色
- `plugins/withAudioMeter.js` — Expo config plugin，prebuild 时生成 Kotlin 原生模块
  （AudioRecord 录音 + YAMNet 推理 + 前台服务）
- `assets/yamnet/` — YAMNet TFLite 模型与类别映射表
- `.github/workflows/` — CI、APK 构建发布与模拟器冒烟测试

## 安全

签名密钥曾以 `release.keystore.b64` 形式提交进仓库，**该密钥已在 v1.3.0 前完成轮换**，
当前代码只从 GitHub Secrets 读取签名材料，泄露文件已从代码与 git 历史中移除。
详见 [SECURITY.md](SECURITY.md)。
