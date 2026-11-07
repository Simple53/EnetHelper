# enetHelper - 全国高校教师网培 / AIGC 赋能高教学习播放助手

[![Platform](https://img.shields.io/badge/Platform-Tampermonkey%20%7C%20Violentmonkey-green.svg)]()
[![Status](https://img.shields.io/badge/Status-Active-brightgreen.svg)]()
[![Version](https://img.shields.io/badge/Version-V1.4.1-blue.svg)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

> 专为 **全国高校教师网络培训中心平台（aigc.enetedu.com）** 打造的全自动学习播放与课程知识库增强脚本。  
> 突破后台切屏休眠、支持课程中心多课程智能扫描未完自动进入、打开网页/登录页秒进播放、全自动跨课连播、一键提取官方 AI 沉淀的**全部课程结构化大纲、核心问答题库(Q&A)、重点金句与逐字稿**！

---

## 🌟 V1.4.1 重磅升级：课程中心（/courses/）多课程智能扫描与自动选课继续学

针对用户在 `https://aigc.enetedu.com/courses/` 页面拥有多门课程，需要自动扫描并进入未完成课程的需求，新增：

### 1. 课程中心多课程自适应深度扫描引擎
- **全要素卡片解析**：智能检索页面上所有专题与课程卡片，自动提取课程标题、跳转链接、进度百分比及学习状态；
- **状态精准识别与优先级排序**：
  - **最高优先级**：正在学习中 / 进行中的未完课程；
  - **次高优先级**：未开始 / 进度为 0% 的待学课程；
  - **自动过滤**：排除全部已完成（进度 100% / 状态显示已结业/已完成）的课程，杜绝重复学已满课程。
- **倒计时自动跳转与自由管控**：
  - 页面顶部自动注入蓝色控制看板，清晰呈现已扫描到的课程总数、待学门数、已完成门数以及当前锁定的目标未完课程；
  - 倒计时 2 秒自动跳转进入目标课程继续学习；
  - 同时提供「**⏸ 暂停自动跳转**」按钮，允许用户随时暂停自动跳、在列表页面自由浏览选课。

---

## 🌟 V1.4.0 特性：彻底攻克后台播放被暂停 + 打开网页/登录页直达播放页

针对“视频依然会暂停播放”、“需要打开网页直接跳转到播放页开始播放（从登录页面/课程列表页直达）”的诉求，V1.4.0 进行了深度根治与导航升级：

### 1. 彻底根除后台暂停：双阶破局与系统级无休眠保活
- **原生极微音量防 Chromium 休眠（破除无声视频挂起机制）**：
  Chromium 内核在检测到不可见且无音频输出（`muted=true`）的视频时，会在底层挂起视频帧解码（`OnBecameOccluded` 挂起解码管线）甚至直接暂停。V1.4.0 将静音实现升级为**原生极微音量（volume=0.0001 且 muted=false）**。物理扬声器绝对听不到任何声响，但浏览器内核判定其为活跃可闻媒体，享受最高级别的后台多媒体播放特权，绝不休眠挂起！
- **双阶激活自愈破局引擎（破除 Chrome Autoplay Policy 自动播放策略）**：
  若在后台或未点击页面时调用直接播放被浏览器策略拒绝，助手自动瞬间降级为极速静音激活启动媒体管道，并在 0.3 秒内平滑切回微音量保活，100% 破局成功。同时加入 1.2 秒 pending 超时重置，彻底杜绝 Promise 挂起导致的死锁。
- **MediaSession 系统级媒体会话接管**：
  接入 `navigator.mediaSession`，强行锁定播放状态为 `playing`，阻断操作系统和 Chromium 因切屏、锁屏或失焦下发的 `pause` 指令。
- **Aliplayer 内部 pause 事件回弹唤醒**：
  不仅代理播放器外部 pause 方法，更直接监听 Aliplayer 内部事件总线派发的 `pause` 事件，在 50ms 内自动重新唤醒 `play()`。
- **常见防作弊/继续学习弹窗自动点击消除**：
  Worker tick 自动扫描“确定”、“继续学习”、“继续播放”、“我知道了”等模态框按钮并自动模拟点击，消除弹窗引起的被动暂停。

### 2. 打开网页/登录页面/课程中心全自动直达播放页（Auto-Navigator）
- **登录页面（`/login`）直达**：
  用户登录成功或检测到有效身份后，助手立即自动检索上次播放课程，**0 秒延迟直接跳转进入播放页开播**！
- **课程中心/列表页（`/courses/`）直达**：
  用户访问 `https://aigc.enetedu.com/courses/` 或平台首页时，助手自动读取历史播放记录直接 replace 跳转，直达播放页，无需手动点选！
- **专题详情页（`/courses/detail`）秒跳**：
  进入专题详情页自动扫描第一门未完成课程，并在 0.8 秒内全自动跳转进入播放页，真正实现“打开网站就自动播放”！
- **HUD 开关控制**：控制面板新增「**开页直达: 开/关**」快捷切换按钮，默认全开。

---

## 🌟 V1.3.0 特性：彻底攻克切标签页停播与缓冲卡死救活

针对“切换标签页后播放助手失效暂停”、“视频流加载缓冲失败卡死”的问题，V1.3.0 进行了底层时钟重构与异常自动恢复：

### 1. 彻底解决切标签页/后台停播的深层根因
- **解除 Web Audio 解码时钟死锁**：早期通过 `AudioContext.createMediaElementSource(video)` 实现静音，但 Chrome 内核在后台标签页静音时会挂起 Web Audio 的 destination pump，反向锁死 `<video>` 的解码时钟（表现为 currentTime 冻结、看似切屏就停）。V1.3.0 回归原生静音时钟，保留独立微音频振荡器保活系统音频通道，解码时钟永不锁死。
- **全域 EventTarget 切屏事件阻断**：不再仅局限于 `window`/`document`，而是面向所有 DOM 容器（包括 React 根节点、Aliplayer 外层容器）彻底拦截 `blur`、`visibilitychange`、`pagehide` 等事件的注册与冒泡，让播放器无法感知任何切屏动作。
- **Aliplayer 外部 pause 拦截**：底层代理 Aliplayer 播放器实例的 `pause()` 方法，阻断播放器底层和失焦回调主动暂停。
- **主业务时钟双保险**：由无降频限制的 Web Worker 每 500ms 持续驱动 `runBackgroundWatchdogTick` 与 `studyLoopTick`，即使 Chrome 将标签页定时器降频至数分钟/次，助手依然精准执行完播判定与连播切换。

### 2. 新增定时平滑刷新（断点秒级还原）
- 针对长时间挂机导致内存泄漏、阿里云 CDN Token 过期等问题，HUD 面板新增「**定时刷新防卡**」下拉设置（可选：关闭 / 10分钟 / 20分钟推荐 / 30分钟 / 45分钟）。
- 刷新前自动通过 `sessionStorage` 暂存当前播放秒数与课程状态，刷新后自动恢复播放位置，无缝继续播放。

### 3. 视频缓冲超时与加载错误自动救活
- 实时追踪播放进度：当视频非暂停但时间轴超过 12 秒无推进时，自动执行“微快进 0.1s”踢活视频解码；
- 若卡死超过 28 秒（CDN 挂死或丢包）或触发视频原生 `error` 事件，助手自动暂存进度并重载页面救活。

---

## 🌟 V1.2 特性：一键导出全课程官方大纲与题库全书

经过对平台接口的深度逆向，平台在每个视频背后早已内置了高精度的 AI 知识资产（无需自己手动转录视频）：
1. **📌 章节大纲与要点速览（AutoChapters）**：包含视频各阶段核心提要与时间戳（如 `[04:20]`）。
2. **❓ 核心问答题库（QuestionsAnsweringSummary）**：官方精选的标准问答对（`Q&A`），直击考试核心考点。
3. **💡 核心知识金句与关键词（KeySentences & Keywords）**：教学重点概念与核心术语。
4. **📝 课堂原声逐字稿（Transcription）**：每句话的文字转录原稿。

### 导出功能亮点：
- **两处极简触发入口**：
  - 在专题目录页（`/courses/detail`）顶部横幅直接提供 **「📚 导出全专题题库大纲」**；
  - 在播放页的悬浮面板（HUD）直接提供 **「📚 导出全课大纲与题库全书」**。
- **自定义范围与格式**：
  - 可选“本专题全部课程”或“仅当前课程”；
  - 自由勾选是否包含大纲、题库、金句、逐字稿；
  - 支持直接导出为格式优雅、带有全书目录导航（TOC）的 **Markdown 文档 (`.md`)** 或标准 **JSON 数据 (`.json`)**！
- **可视化抓取进度**：弹窗内实时显示每门课、每个小节的抓取进度条，完成后自动触发浏览器文件下载。

---

## 🌟 V1.1 核心突破与后台持久播放机制解析

### 1. 为什么之前切换到其他应用后台会停播？（技术根因与破解）
- **Chromium 原生底层视频遮挡挂起机制 (`WebMediaPlayerImpl::OnBecameOccluded`)**：
  在 Chromium（Chrome / Edge）内核中，当用户切换到其他应用（如微信、Word、VSCode 等），浏览器窗口失去焦点或被其他全屏/最大化窗口遮挡（Occluded）。  
  如果此时视频设置了 `video.muted = true`（或音量为 0），Chromium 会判定该视频既看不见又听不见，**内核层面直接暂停视频帧解码并挂起播放管线**！
- **V1.1 独创【Web Audio 软静音】破局**：
  - 脚本彻底抛弃会导致浏览器判定为静音的 `video.muted = true`，**保持视频原生为 `unmuted`（播放状态）**。
  - 使用 Web Audio API 的 `AudioContext` 将视频音频图层接入 `GainNode`，在音频输出前将增益衰减为 `0.0`。
  - **成果**：在浏览器与系统内核看来，当前标签页拥有活跃的媒体音频输出（标签页带 🔊 标识），享有最高级别的后台多媒体播放优先级，**Chromium 彻底豁免后台休眠与视频挂起**；同时物理扬声器 100% 完全静音！

### 2. 独立 Web Worker 后台时钟守护（彻底免疫浏览器定时器降频）
- 现代浏览器对后台非活动窗口的 `setInterval` 与 `setTimeout` 存在深度降频惩罚（降频至 1 秒甚至 1 分钟/次），导致后台监控失效。
- 助手使用独立线程的 **Web Worker 产生不受控高频时钟**（每 400ms 一次 tick）。由于 Worker 运行在独立系统线程，绝不会受浏览器后台节流影响，确保小节播完判定、卡顿踢活与连播跳转瞬间响应。

### 3. 系统级屏幕常亮锁（Screen WakeLock API）
- 内置 `navigator.wakeLock` 机制，在播放期间持续申请屏幕常亮唤醒锁，防止电脑因长时间在后台运行而进入系统休眠或锁屏。

### 4. 📺 一键画中画小窗支持（系统级浮窗置顶）
- 控制面板新增 **「📺 画中画」** 按钮，支持一键将视频拉出为桌面置顶小窗，即使在全屏游戏、编程或码字时，也享有操作系统最高级别的图形渲染优先级。

### 5. 跨课程全自动连播（Cross-Course Auto-Play）
- 针对用户指定的专题页面（如 `https://aigc.enetedu.com/courses/detail/?id=future-teacher-topic-180201`）：
  - 自动捕获该专题下的全量课程目录（课程 ID、课程名称、学时、是否已完成）。
  - 在当前课程的全部小节学完后，**自动检索并跨课跳转至本专题下的下一门未完成课程**，开启无缝全自动轮播！
  - 专题全部课程修满后，自动弹窗庆祝并返回专题目录页面。
- 在专题目录页面注入 **「🚀 一键开启跨课连播」** 快捷按钮，一键启动全专题挂机。

### 6. Aliplayer 原型接管与拖动限制解锁
- 平台播放器基于阿里云 Aliplayer 打造，默认配置了 `watchEndTime: j.current + 2` 严格锁定快进与拖动时间点。
- 助手直接劫持接管 `window.Aliplayer` 构造函数，自动重设 `watchEndTime = 999999`，解锁拖拽与自由调整限制，并提供全局实例控制接口。

### 7. 优雅可拖拽悬浮控制面板（HUD）
- **紧凑轻盈**：提供展开/折叠双视图。折叠为极简的极光蓝圆形徽标，展开为多功能控制面板。
- **全自由拖拽**：鼠标/触摸任意拖拽，位置通过 `localStorage` 自动记忆跨页面继承。
- **功能完备**：
  - 显示当前专题/课程标题、小节序号与实时播放百分比。
  - 播放/暂停一键切换（与防切屏互不冲突）。
  - 倍速调节（支持 `1.0x`、`1.25x`、`1.5x`、`2.0x` 快捷键及自由小数输入）。
  - 小节连播开关、跨课连播开关、软静音开关、画中画切换。
  - 下一小节 / 下一课程手动快捷跳转。
  - 状态指示：“● 软静音防挂起激活”、“● Worker时钟守护中”。

---

## 🛠️ 安装与使用方法

### 第 1 步：安装用户脚本管理器
推荐使用 Chrome、Edge 或 Firefox 浏览器，并安装主流脚本扩展：
- [Tampermonkey (油猴官方插件)](https://www.tampermonkey.net/)
- 或 [Violentmonkey (暴力猴)](https://violentmonkey.github.io/)

### 第 2 步：安装脚本
1. 打开 Tampermonkey 管理面板，点击 **「添加新脚本」**。
2. 将本项目根目录下的 [`enet_study_assistant.user.js`](file:///g:/onedrive/smallprjs/Dev_enetedu/enet_study_assistant.user.js) 内容全部复制并粘贴保存。
3. 确保脚本处于 **「已启用」** 状态。

### 第 3 步：开始学习
1. 访问专题培训页面：  
   `https://aigc.enetedu.com/courses/detail/?id=future-teacher-topic-180201`
2. 点击页面顶部新出现的 **「🚀 一键开启跨课连播」** 按钮，或者直接点击任意课程进入播放页。
3. 进入播放页后，悬浮控制面板将自动加载并开启接管。你可以将浏览器最小化或切换到其他工作窗口，助手将在后台持续自动播放并逐课推进！

---

## 📋 功能配置项说明

面板中所有配置均会自动持久化到浏览器本地存储中，页面刷新或跳转均自动延续：

| 配置项 | 默认值 | 作用说明 |
| :--- | :---: | :--- |
| **接管开关** | `开启` | 总控开关，暂停后将恢复平台原生播放行为 |
| **小节连播** | `开启` | 当前小节播完后自动切换至本课下一集 |
| **跨课连播** | `开启` | 本课全部小节播完后，自动检索并进入专题内下一门未完成课程 |
| **静音播放** | `开启` | 自动静音播放，适合在办公室、会议室或后台挂机时使用 |
| **播放倍速** | `1.0x` | 支持 0.5x ~ 4.0x，平台原生长线建议使用 1.0x~1.5x 保证平台学时上报完全合规 |

---

## 🔬 技术原理与接口架构

```mermaid
flowchart TD
    subgraph Browser["底层注入 (document-start)"]
        EventInterception["EventTarget 事件拦截<br/>(拔除 visibilitychange / blur / pagehide)"]
        PropOverride["Document 属性伪装<br/>(hidden=false, visibilityState=visible)"]
        AudioKeepAlive["Web Audio 极微音频振荡器<br/>(阻止 Chromium 标签休眠与降频)"]
        BCIsolation["BroadcastChannel 隔离<br/>(防多标签互斥暂停)"]
        AliplayerHook["Aliplayer 构造拦截<br/>(解锁 watchEndTime=999999 拖动限制)"]
    end

    subgraph WatchPage["播放页面 (/courses/watch)"]
        VideoElement["<video> 媒体元素"]
        LessonTree["课时列表 (button[data-lesson-index])"]
        HeartbeatDaemon["守护轮询检测 (每500ms)"]
        AutoNextEngine["小节自动切换引擎 (缓冲 1.5s 上报)"]
    end

    subgraph CrossCourse["跨课连播引擎"]
        TopicCache["本地专题课程队列缓存 (localStorage)"]
        NextCourseResolver["未完成课程探测器"]
        AutoNavigator["自动路由跳转 (/courses/watch?courseId=...&topicId=...)"]
    end

    EventInterception --> VideoElement
    PropOverride --> VideoElement
    AudioKeepAlive --> VideoElement
    BCIsolation --> VideoElement
    AliplayerHook --> VideoElement

    HeartbeatDaemon --> VideoElement
    VideoElement -->|播放结束| AutoNextEngine
    AutoNextEngine -->|还有下一节| LessonTree
    AutoNextEngine -->|当前课全满| CrossCourse
    CrossCourse --> TopicCache
    TopicCache --> NextCourseResolver
    NextCourseResolver --> AutoNavigator
```

---

## ⚠️ 注意事项与免责声明

1. **学时统计合规说明**：该平台后端（`courseLearning.create`）会校验实际上报的累计累积秒数（`totalDuration`）与最大播放时间（`maxPlayedTime`）。建议使用常规倍速（1.0x ~ 1.5x）进行学习，请勿尝试使用百倍速脚本修改时间轴，以免后端审计判定学时异常。
2. **多端登录提示**：脚本已隔离当前浏览器内部的多标签冲突，但如果账号在手机端或其他电脑同时登录，可能会触发服务端的单点登录下线。
3. **免责声明**：本项目仅供高校教师学术交流、自动化辅助及个人学习提升使用，请遵守相关网络培训规范与用户协议。
