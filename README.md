# EnetHelper - 全国高校教师网培 / AIGC 赋能高教学习助手

<div align="center">

[![Version](https://img.shields.io/badge/Version-V1.6.0-blue.svg)](https://github.com/Simple53/EnetHelper)
[![Platform](https://img.shields.io/badge/Platform-Tampermonkey%20%7C%20Violentmonkey-green.svg)](https://www.tampermonkey.net/)
[![Target](https://img.shields.io/badge/Target-aigc.enetedu.com-orange.svg)](https://aigc.enetedu.com/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

**专为全国高校教师网络培训中心平台（`aigc.enetedu.com`）打造的高效学习辅助用户脚本（Userscript）。**  
支持打开网页秒进播放页、课程中心智能扫描、彻底解决后台切屏休眠、小节与跨课全自动连播、一键解锁未选修课程、批量下载全课高清视频，以及一键导出官方 AI 知识库大纲与题库全书。

[**⚡ 国内直连一键订阅安装**](https://fastly.jsdelivr.net/gh/Simple53/EnetHelper@main/enet_study_assistant.user.js) · [**🌐 GitHub 原生订阅**](https://raw.githubusercontent.com/Simple53/EnetHelper/main/enet_study_assistant.user.js) · [**📖 使用说明**](#-使用指南) · [**🛠️ 功能特性**](#-核心功能) · [**🐛 问题反馈**](https://github.com/Simple53/EnetHelper/issues)

</div>

---

## 📦 安装方式（Tampermonkey 链接订阅）

本项目支持 **Tampermonkey / Violentmonkey** 链接订阅安装，安装后可**自动检测并同步 GitHub 最新版本更新**。

### 第 1 步：安装脚本管理器

在浏览器中安装任意一款主流用户脚本管理器（推荐 Chrome / Edge / Firefox）：
- **Tampermonkey（油猴）**：[Chrome / Edge 商店或官网下载](https://www.tampermonkey.net/)
- **Violentmonkey（暴力猴）**：[官网下载](https://violentmonkey.github.io/)

> ⚠️ **浏览器权限提示**：使用 Chrome / Edge 扩展时，请确认已在浏览器的「扩展程序管理」中开启 **「开发人员模式」**（部分 Chromium 内核版本需开启后才允许运行用户脚本）。

### 第 2 步：通过订阅链接一键安装

#### 方式 A：点击直接安装（推荐 · 国内免 VPN 直连）
已安装 Tampermonkey 后，直接点击下方任意一条订阅链接，浏览器会自动弹出油猴安装确认页，点击 **「安装」** 即可：

- **国内直连 CDN 订阅链接（推荐 · Fastly jsDelivr，免 VPN）**：  
  👉 https://fastly.jsdelivr.net/gh/Simple53/EnetHelper@main/enet_study_assistant.user.js
- **国内实时镜像订阅链接（无缓存，秒同步最新提交）**：  
  👉 https://gh-proxy.com/https://raw.githubusercontent.com/Simple53/EnetHelper/main/enet_study_assistant.user.js
- **GitHub 官方 Raw 链接（需境外网络环境）**：  
  👉 https://raw.githubusercontent.com/Simple53/EnetHelper/main/enet_study_assistant.user.js

#### 方式 B：在 Tampermonkey 中手动导入订阅 URL
若点击链接未自动跳转安装页面，可手动导入：
1. 点击浏览器右上角 **Tampermonkey 图标** → **「管理面板」**。
2. 切换到顶部 **「实用工具」** 选项卡。
3. 在 **「从 URL 安装」** 输入框中粘贴国内直连订阅地址并点击 **「安装」**：
   ```text
   https://fastly.jsdelivr.net/gh/Simple53/EnetHelper@main/enet_study_assistant.user.js
   ```
4. 脚本内置国内直连 `@updateURL` 与 `@downloadURL`，后续在管理面板点击「检查用户脚本更新」也无需 VPN 即可自动升级。

> 💡 **本地手动安装备选**：也可直接下载仓库中的 [`enet_study_assistant.user.js`](./enet_study_assistant.user.js) 拖入 Tampermonkey 管理面板安装。

---

## ✨ 核心功能

### 1. 智能导航与多课程扫描
- **开页秒进播放**：访问登录页（登录成功后）、课程中心首页（`/courses/`）或专题详情页时，自动检索历史进度或未完成课程，直接跳转至播放页开播。
- **课程中心深度扫描**：在 `/courses/` 页面自动扫描全部课程卡片进度，优先锁定“进行中”和“未开始”的课程，排除已完成课程，并在顶部注入控制看板（支持随时暂停自动跳转）。

### 2. 彻底攻克后台切屏暂停与休眠
- **全域失焦事件拦截**：在 `document-start` 阶段代理 `EventTarget.prototype.addEventListener`，丢弃 `visibilitychange`、`blur`、`pagehide`、`freeze` 等切屏监听；伪装 `document.hidden = false` 与 `visibilityState = 'visible'`。
- **原生极微音量防 Chromium 挂起**：将静音升级为原生微音量（`volume = 0.0001, muted = false`），配合 Web Audio 极微音频保活，让浏览器内核判定为活跃可闻媒体，彻底免除后台标签页挂起与解码冻结。
- **双阶自动播放破局 & MediaSession 接管**：自动绕过 Chrome Autoplay Policy 限制；接入 `navigator.mediaSession` 锁定播放状态为 `playing`；拦截 Aliplayer 内部 `pause` 事件并在 50ms 内自动唤醒。
- **Web Worker 高频时钟 & 异常自愈**：使用独立线程 Web Worker 驱动 400ms~500ms 守护循环，不受后台定时器降频影响；自动点击消除防作弊/继续学习确认弹窗；缓冲卡死超过 12s 自动微快进踢活，超过 28s 自动暂存进度刷新恢复；支持自定义定时平滑刷新（10~45 分钟）。

### 3. 全自动连播与悬浮控制面板（HUD）
- **解锁拖动限制**：接管 `window.Aliplayer` 构造函数，解锁 `watchEndTime` 拖拽限制。
- **小节与跨课自动连播**：当前小节播完自动切下一讲；整门课程学完后，自动检索当前专题内下一门未完成课程并无缝跨课跳转。
- **可拖拽悬浮面板**：支持展开/折叠与位置记忆，集成倍速调节（`0.5x ~ 4.0x`）、画中画浮窗、开页直达开关、定时刷新、手动切集/切课、大纲导出与视频批量下载入口。

### 4. 未选课程一键解锁 + 全课高清视频批量下载
- **自动批量解锁未选课程**：接入平台选课接口，导出或下载前可自动静默选修本专题下所有未选课程，确保全部课时树与资源均可获取。
- **三种交付模式（专为几十 GB 超大视频设计）**：
  1. **🚀 导出离线断点续传脚本包（强烈推荐）**：生成 `【一键极速断点续传下载】.bat` + `aria2_tasks.txt` + `urls_list.txt`。脚本自动按课程建立子文件夹，优先调用 `aria2c` 多线程满速下载，若未安装则自动无缝回退使用 Windows 内置 `curl -C -` 断点续传。零浏览器内存占用，彻底杜绝几十 GB 大文件下载导致的浏览器内存崩溃（OOM）。
  2. **📋 复制全量 MP4 直链清单**：一键提取所有视频带 CDN 凭证的 MP4 直链，支持一键复制或保存 `.txt`，可直接导入 IDM、迅雷、网盘离线下载。
  3. **🌐 浏览器受控串行排队下载**：单任务间隔 1.5 秒依次触发下载，避免并发崩溃（适合单小节或少量视频）。

### 5. 官方 AI 知识库大纲与题库全书导出
- 直接聚合平台官方 AI 知识库（`/media/meet/get`），无需手动转录即可一键导出：
  - 📌 **结构化章节大纲**（带时间戳与要点提要）
  - ❓ **核心问答题库（Q&A）**
  - 💡 **核心知识金句与关键词**
  - 📝 **课堂原声逐字稿全文**（默认不勾选，取消勾选可缩减约 95% 文档体积）
- 支持导出为带目录导航的 **Markdown（`.md`）** 或结构化 **JSON（`.json`）** 文件。

---

## 📖 使用指南

1. 安装脚本并确保处于 **「已启用」** 状态。
2. 登录并打开平台首页 `https://aigc.enetedu.com/courses/` 或具体专题页面（如 `https://aigc.enetedu.com/courses/detail/?id=future-teacher-topic-180201`）。
3. **自动挂机学习**：
   - 脚本会自动扫描未完成课程并跳转进入播放页；
   - 右下角/侧边将出现悬浮控制面板（HUD），可随时调整倍速、静音、定时刷新或暂停自动跳转；
   - 切到其他应用或最小化窗口，视频会在后台持续播放并自动跨课连播。
4. **导出大纲与下载视频**：
   - 在 **专题详情页顶部横幅** 或 **播放页 HUD 面板** 中，点击 **「📚 导出全课大纲题库」** 或 **「📥 批量下载全部视频」**；
   - 推荐默认保持勾选 **「自动一键解锁未选修课程」**，即可一次打包全部课程资源。

---

## ⚙️ 面板配置项说明

所有设置均自动持久化至浏览器 `localStorage`，跨页面跳转及刷新后自动生效：

| 配置项 | 默认值 | 说明 |
| :--- | :---: | :--- |
| **接管开关** | `开启` | 总控开关，关闭后恢复平台原生播放与暂停行为 |
| **开页直达** | `开启` | 打开网站/登录页/课程中心时自动跳转至未完成课程播放页 |
| **自动登录** | `开启` | 根据本机缓存的 Token/refreshToken 无感续期或自动填充缓存账号登录（含验证码停手提示与一键清除缓存） |
| **小节连播** | `开启` | 当前小节播完后自动切换至本课下一讲 |
| **跨课连播** | `开启` | 本课全部小节播完后自动进入专题内下一门未完成课程 |
| **静音播放** | `开启` | 开启极微音量保活静音，物理无声且不被内核挂起 |
| **定时刷新** | `20分钟` | 定期平滑刷新页面并从断点秒级恢复，防止长时挂机内存泄漏或 Token 过期 |
| **播放倍速** | `1.0x` | 支持 `0.5x ~ 4.0x`（建议使用 `1.0x ~ 1.5x` 以符合平台学时校验） |

---

## 🏗️ 技术架构

```mermaid
flowchart TD
    subgraph Kernel["底层注入 (document-start)"]
        EventInterception["EventTarget 事件拦截<br/>(拔除 visibilitychange / blur / pagehide)"]
        PropOverride["Document 属性伪装<br/>(hidden=false, visibilityState=visible)"]
        AudioKeepAlive["极微音量 + AudioContext 保活<br/>(阻止 Chromium 标签休眠与降频)"]
        BCIsolation["BroadcastChannel 隔离<br/>(防多标签互斥暂停)"]
        AliplayerHook["Aliplayer 构造拦截<br/>(解锁 watchEndTime 限制 & pause 回弹)"]
    end

    subgraph WatchPage["播放守护与连播引擎 (/courses/watch)"]
        VideoElement["<video> 媒体元素"]
        WorkerClock["Web Worker 独立高频时钟 (400ms)"]
        LessonTree["课时列表 & 自动切集引擎"]
        CrossCourse["跨课连播探测器"]
    end

    subgraph DataEngine["课程资产与批量交付引擎"]
        AutoEnroll["未选课程批量解锁<br/>(user-elective/batch-create)"]
        KnowledgeExport["AI 知识库聚合导出<br/>(Markdown / JSON)"]
        VideoBatch["VOD 视频直链解析<br/>(Bat+Aria2/Curl 断点续传脚本包)"]
    end

    Kernel --> VideoElement
    WorkerClock --> VideoElement
    VideoElement -->|播放结束| LessonTree
    LessonTree -->|本课全满| CrossCourse
    AutoEnroll --> KnowledgeExport
    AutoEnroll --> VideoBatch
```

---

## 📝 更新日志

- **V1.6.0**：彻底修复「卡顿、连续播放同一秒死循环」问题（修复 `applyVideoMute`/`setupMediaSession` 作用域 `ReferenceError`、新增 15s 刷新冷却与同秒重试前跳 `+2s`/3 次上限保护、三级智能卡顿无损软唤醒）；新增网页黄色警告弹窗识别与安全避让（禁主动 seek / 倍速回退 `1.0x` / 过期自动续期）；收紧弹窗自动点击范围杜绝误点页面普通按钮；新增基于网页缓存的三层自动登录与无感 `refreshToken` 续期（含 HUD 开关与一键清除登录缓存）。
- **V1.5.0**：新增未选修课程一键批量解锁；新增全课高清视频批量下载管理器（支持 Aria2/Windows `.bat` 离线断点续传脚本包、MP4 直链清单、浏览器串行排队）；优化大纲逐字稿体积提示。
- **V1.4.1**：新增 `/courses/` 课程中心多课程深度扫描与自动选课跳转看板。
- **V1.4.0**：升级原生极微音量保活与双阶自动播放破局，接入 MediaSession 接管与防作弊弹窗自动消除；新增打开网页/登录页秒进播放页。
- **V1.3.0**：引入 Web Worker 独立时钟彻底解决切标签页降频停播；新增缓冲卡死自愈与定时平滑刷新。
- **V1.2.0**：新增一键导出官方 AI 结构化大纲、核心问答题库（Q&A）、知识金句与全文逐字稿。
- **V1.0.0 ~ V1.1.0**：实现基础防切屏拦截、Aliplayer 拖动解锁、小节/跨课连播与悬浮 HUD 控制面板。

---

## ⚠️ 注意事项与免责声明

1. **学时统计合规说明**：平台后端会校验实际上报的累计播放秒数与最大播放时间，建议使用常规倍速（`1.0x ~ 1.5x`）正常挂机学习，切勿异常篡改时间轴。
2. **多端登录提示**：脚本已隔离同浏览器多标签页冲突，但若同一账号在手机端或其他电脑同时登录，可能会触发平台单点登录下线。
3. **免责声明**：本项目仅供高校教师个人学习辅助与技术交流使用，请遵守相关网络培训平台规范与用户协议，勿将下载的课程视频用于任何商业或公开传播用途。

---

## 📄 开源协议

本项目基于 [MIT License](https://opensource.org/licenses/MIT) 开源。
