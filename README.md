# enetHelper - 全国高校教师网培 / AIGC 赋能高教学习播放助手

[![Platform](https://img.shields.io/badge/Platform-Tampermonkey%20%7C%20Violentmonkey-green.svg)]()
[![Status](https://img.shields.io/badge/Status-Active-brightgreen.svg)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

> 专为 **全国高校教师网络培训中心平台（aigc.enetedu.com）** 打造的全自动学习播放增强脚本。  
> 解决切屏暂停、多标签冲突、无法跨课连播、后台休眠停播等痛点，助力高校教师高效完成专题培训与学时累积。

---

## 🌟 核心突破与亮点

### 1. 彻底解除切屏/失焦暂停（真·后台运行）
- **底层监听阻断**：在 `document-start` 阶段重写 `EventTarget.prototype.addEventListener`，直接剔除平台向 `window` 与 `document` 注册的 `visibilitychange`、`webkitvisibilitychange`、`blur`、`focusout`、`pagehide` 等监听器。
- **捕获阶段双重防御**：在顶层事件捕获阶段主动拦截并销毁失焦与切屏事件，阻断一切潜在监控脚本。
- **状态属性覆写**：全局覆写 `document.hidden = false`、`document.visibilityState = 'visible'` 与 `document.hasFocus = () => true`，页面永远认为自身处于前台聚焦状态。
- **非用户暂停拦截**：深度接管 `HTMLMediaElement.prototype.pause`，仅允许用户手动点击暂停或播放自然结束时的 pause 调用，彻底免疫由于窗口切走引发的代码级强制暂停。

### 2. Chromium 后台睡眠防降频（Web Audio 极微音频保活）
- Chromium / 现代浏览器会对长时间置于后台的标签页进行 CPU 节流、定时器降频（Timer Throttling）甚至挂起媒体管线。
- 助手内置轻量 Web Audio API 振荡器（振幅设为 `0.00001`，完全人耳不可听），激活浏览器的媒体后台保活机制，**确保后台、最小化窗口、分屏办公、全屏玩游戏或打字时，视频播放与学时心跳上报永不中断**。

### 3. 多标签页冲突隔离（BroadcastChannel 独立化）
- 官方平台在客户端使用了 `BroadcastChannel("video-playback")` 通信机制，一旦在同一浏览器打开多个标签页或同时播放，会跨标签触发 `"已有浏览器标签正在播放，当前视频已暂停"` 并强制掐断播放。
- 助手动态拦截 `window.BroadcastChannel`，为各标签分配独立隔离频道，从底层解除多标签页互踢限制，支持多页面并行学习。

### 4. 单课内小节自动连播（Auto-Next）
- 实时侦测视频播放进度与 `ended` 事件。
- 视频学满（进度达到 99.2% 或自然播放完毕）后，预留 1.5 秒缓冲时间确保官方客户端调用 `courseLearning.create` 完成有效学时心跳上报。
- 自动定位并点击下一小节 `button[data-lesson-index]`，自动无缝启动下一集播放。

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
  - 小节连播开关、跨课连播开关、静音开关。
  - 下一小节 / 下一课程手动快捷跳转。
  - 绿灯指示当前「防切屏」与「WebAudio 保活」运行状态。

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
