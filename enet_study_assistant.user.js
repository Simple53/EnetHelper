// ==UserScript==
// @name         全国高校网培/AIGC赋能高教 - 学习播放助手(V1.6.0)
// @namespace    https://github.com/Simple53/EnetHelper
// @version      1.6.0
// @description  专为全国高校教师网络培训中心平台(aigc.enetedu.com)打造的高效播放助手：基于网页缓存的自动登录与无感Token续期、三级智能卡顿自愈彻底解决连续播放同一秒死循环、黄色警告弹窗识别与安全避让、课程中心多课程智能扫描、开页/登录页秒进播放页、双阶激活后台永不暂停、独立Worker时钟防降频、定时平滑刷新、小节与跨课连播、一键解锁未选修课程、导出全课大纲题库(Markdown/JSON)与视频批量离线断点续传下载
// @author       Simple53
// @homepageURL  https://github.com/Simple53/EnetHelper
// @supportURL   https://github.com/Simple53/EnetHelper/issues
// @updateURL    https://fastly.jsdelivr.net/gh/Simple53/EnetHelper@main/enet_study_assistant.user.js
// @downloadURL  https://fastly.jsdelivr.net/gh/Simple53/EnetHelper@main/enet_study_assistant.user.js
// @license      MIT
// @match        *://aigc.enetedu.com/*
// @match        *://*.enetedu.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    console.log("[enetHelper V1.6.0] 全国高校教师网培学习播放助手已启动(防同秒卡顿死循环+缓存自动登录+无感续期)...");

    // =========================================================================
    // 0. 主页面上下文核心注入：从底层彻底阻断切屏暂停 + 多窗口冲突 + 后台保活
    // =========================================================================
    (function () {
        console.log("[enetHelper 内核] 正在安装防切屏拦截器、多窗口隔离层与媒体控制增强...");

        window._masterEnabled = localStorage.getItem('enet_master_enabled') !== 'false';
        window._targetSpeed = parseFloat(localStorage.getItem('enet_custom_speed') || '1.0');
        window._allowUserPause = !window._masterEnabled;
        window._isSeeking = false;
        window._tabId = 'enet_tab_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        window._currentAliplayer = null;

        // =============================================================
        // 核心突破 1：全局拔除切屏/失焦/离开页面监听器的注册权限 (面向所有 EventTarget)
        // =============================================================
        var origAddEventListener = EventTarget.prototype.addEventListener;
        var BLOCKED_EVENTS = {
            'visibilitychange': true,
            'webkitvisibilitychange': true,
            'blur': true,
            'focusout': true,
            'focusin': true,
            'pagehide': true,
            'pageshow': true,
            'freeze': true,
            'resume': true,
            'mouseleave': true
        };

        EventTarget.prototype.addEventListener = function (type, listener, options) {
            // 无论挂载在 window、document 还是任意 DOM 容器(如 React 根节点/阿里播放器容器)上一律丢弃
            if (BLOCKED_EVENTS[type]) {
                return;
            }
            if (type === 'storage' && this === window) {
                return;
            }
            return origAddEventListener.apply(this, arguments);
        };

        var origDispatchEvent = EventTarget.prototype.dispatchEvent;
        EventTarget.prototype.dispatchEvent = function (event) {
            if (event && event.type && BLOCKED_EVENTS[event.type]) {
                return false;
            }
            return origDispatchEvent.apply(this, arguments);
        };

        // =============================================================
        // 核心突破 2：捕获阶段事件阻断 (双保险，彻底阻绝任何切屏事件传播)
        // =============================================================
        ['visibilitychange', 'webkitvisibilitychange', 'blur', 'focusout', 'pagehide', 'mouseleave'].forEach(function (evt) {
            try {
                origAddEventListener.call(document, evt, function (e) {
                    e.stopImmediatePropagation();
                    e.stopPropagation();
                    e.preventDefault();
                }, true);
                origAddEventListener.call(window, evt, function (e) {
                    e.stopImmediatePropagation();
                    e.stopPropagation();
                    e.preventDefault();
                }, true);
            } catch (_) {}
        });

        // =============================================================
        // 核心突破 3：完全覆写可见性与焦点状态 + 属性 setter 拦截
        // =============================================================
        try {
            Object.defineProperty(Document.prototype, 'hidden', { get: function () { return false; }, configurable: true });
            Object.defineProperty(document, 'hidden', { get: function () { return false; }, configurable: true });
            Object.defineProperty(Document.prototype, 'visibilityState', { get: function () { return 'visible'; }, configurable: true });
            Object.defineProperty(document, 'visibilityState', { get: function () { return 'visible'; }, configurable: true });
            Object.defineProperty(Document.prototype, 'webkitHidden', { get: function () { return false; }, configurable: true });
            Object.defineProperty(Document.prototype, 'webkitVisibilityState', { get: function () { return 'visible'; }, configurable: true });
            Document.prototype.hasFocus = function () { return true; };
            document.hasFocus = function () { return true; };

            Object.defineProperty(document, 'onvisibilitychange', { get: function () { return null; }, set: function () {}, configurable: true });
            Object.defineProperty(window, 'onblur', { get: function () { return null; }, set: function () {}, configurable: true });
            Object.defineProperty(window, 'onfocus', { get: function () { return null; }, set: function () {}, configurable: true });
            Object.defineProperty(document, 'onblur', { get: function () { return null; }, set: function () {}, configurable: true });
            Object.defineProperty(document, 'onfocus', { get: function () { return null; }, set: function () {}, configurable: true });
        } catch (e) {}

        // =============================================================
        // 核心突破 4：原生微音量防休眠 (彻底打破Chromium后台无声视频挂起机制)
        // =============================================================
        function applyVideoMute(video) {
            if (!video) return;
            var autoMute = localStorage.getItem('enet_auto_mute') !== 'false';
            var targetMuted = false;
            var targetVolume = autoMute ? 0.0001 : 1.0;
            // 脏检查：避免每 500ms 重复写入触发多余 volumechange 事件
            if (video.muted !== targetMuted) {
                video.muted = targetMuted;
            }
            if (Math.abs((video.volume || 0) - targetVolume) > 0.00005) {
                try { video.volume = targetVolume; } catch (_) {}
            }
        }
        window._enetApplyMute = applyVideoMute;

        // 系统级 MediaSession API 持续挂载与防暂停托管
        function setupMediaSession() {
            if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && navigator.mediaSession) {
                try {
                    if (navigator.mediaSession.playbackState !== 'playing' && window._masterEnabled && !window._allowUserPause) {
                        navigator.mediaSession.playbackState = 'playing';
                    }
                    if (!window._enetMediaSessionBound) {
                        window._enetMediaSessionBound = true;
                        var resumePlay = function () {
                            var v = document.querySelector('video');
                            if (v && window._masterEnabled && !window._allowUserPause) {
                                try { v.play(); } catch (_) {}
                            }
                        };
                        navigator.mediaSession.setActionHandler('pause', function () {
                            if (window._allowUserPause) return;
                            console.log("[enetHelper] 拦截系统级 MediaSession pause 指令，维持播放");
                            resumePlay();
                        });
                        navigator.mediaSession.setActionHandler('play', resumePlay);
                    }
                } catch (_) {}
            }
        }
        window._enetSetupMediaSession = setupMediaSession;

        // 持续微音频信号保活 (白噪音/微弱振荡维持系统音频通道畅通)
        function initConstantWakeOscillator() {
            try {
                var AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                if (!window._enetAudioCtx) {
                    window._enetAudioCtx = new AudioCtx();
                }
                var ctx = window._enetAudioCtx;
                if (window._enetOscStarted) return;
                window._enetOscStarted = true;

                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                gain.gain.value = 0.000001;
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                console.log("[enetHelper] 独立背景防休眠微振荡器已启动");
            } catch (_) {}
        }

        // 判断元素是否属于本助手自己的 UI（严禁自动误点）
        function isHelperElement(el) {
            if (!el || typeof el.closest !== 'function') return false;
            return Boolean(el.closest('#enet-assistant-hud, #enet-export-modal, #enet-video-download-modal, #enet-course-center-banner, #enet-auto-start-banner, #enet-login-banner'));
        }

        function isElementVisible(el) {
            if (!el) return false;
            if (el.offsetParent !== null) return true;
            try {
                var style = window.getComputedStyle(el);
                return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
            } catch (_) {
                return false;
            }
        }

        // 侦测网页黄色警告弹窗 / Toast 提示并安全避让
        var lastWarningHandledText = '';
        var lastWarningHandledAt = 0;

        function detectWarningToasts() {
            try {
                var warningSelectors = [
                    '.ant-message-warning',
                    '.ant-alert-warning',
                    '.ant-notification-notice-warning',
                    '.el-message--warning',
                    '.el-alert--warning',
                    '[class*="toast"][class*="warn"]',
                    '[class*="message"][class*="warn"]',
                    '[class*="alert"][class*="warn"]',
                    '[class*="bg-yellow"]',
                    '[class*="bg-amber"]'
                ].join(',');
                var candidates = Array.from(document.querySelectorAll(warningSelectors));
                for (var i = 0; i < candidates.length; i++) {
                    var el = candidates[i];
                    if (isHelperElement(el) || !isElementVisible(el)) continue;
                    var text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                    if (!text || text.length > 200) continue;

                    var now = Date.now();
                    if (text === lastWarningHandledText && now - lastWarningHandledAt < 5000) continue;
                    lastWarningHandledText = text;
                    lastWarningHandledAt = now;

                    window._enetLastWarningText = text;
                    window._enetLastWarningAt = now;
                    console.warn('[enetHelper] 检测到网页黄色警告弹窗:', text);

                    // 1. 拖动 / 快进 / 进度异常类警告：立即禁止主动 seek 踢活 30 秒，避免循环触发
                    if (/拖动|快进|跳播|进度|请勿操作|watchEndTime|异常播放|未看完/i.test(text)) {
                        window._enetSeekBlockedUntil = now + 30000;
                        if (window._enetShowStatus) {
                            window._enetShowStatus('检测到平台提示，已暂停自动踢活 30s 防止卡死');
                        }
                    }

                    // 2. 倍速异常类警告：自动临时回退 1.0x 原速
                    if (/倍速|太快|播放速度|异常速度/i.test(text)) {
                        window._enetForceNormalSpeedUntil = now + 120000;
                        var v = document.querySelector('video');
                        if (v && origDesc && origDesc.set) {
                            try { origDesc.set.call(v, 1.0); } catch (_) {}
                        }
                        if (window._enetShowStatus) {
                            window._enetShowStatus('检测到倍速警告，已临时恢复 1.0x 原速');
                        }
                    }

                    // 3. 登录过期 / 未登录提示：尝试使用缓存 refreshToken 静默续期
                    if (/登录已过期|请重新登录|未登录|登录失效|token|凭证过期|401/i.test(text)) {
                        if (window._enetTrySilentRefresh) {
                            window._enetTrySilentRefresh('warning-toast');
                        }
                    }
                }
            } catch (_) {}
        }
        window._enetDetectWarningToasts = detectWarningToasts;

        // 自动侦测并关闭真正的弹窗对话框（严格限定在弹窗容器内，绝不误点普通页面按钮）
        var lastDialogClickAt = 0;

        function dismissOverlayDialogs() {
            var now = Date.now();
            if (now - lastDialogClickAt < 3000) return;

            var dialogSelector = '[role="dialog"], [role="alertdialog"], .ant-modal-wrap, .ant-modal, .el-dialog, .el-message-box, [class*="modal-content"], [class*="dialog-content"]';
            var dialogs = Array.from(document.querySelectorAll(dialogSelector));
            for (var d = 0; d < dialogs.length; d++) {
                var dialog = dialogs[d];
                if (isHelperElement(dialog) || !isElementVisible(dialog)) continue;

                var modalButtons = Array.from(dialog.querySelectorAll('button, div[role="button"], a.ant-btn'));
                for (var i = 0; i < modalButtons.length; i++) {
                    var btn = modalButtons[i];
                    if (isHelperElement(btn) || !isElementVisible(btn)) continue;
                    var text = (btn.innerText || '').trim();
                    // 严格匹配防挂机/继续观看/知道了类按钮，移除高危的“提交/跳过/关闭”以免误触答题表单
                    if (/^(确定|继续学习|继续播放|我知道了|开始播放|知道了|确认)$/i.test(text) ||
                        text.includes('继续学习') || text.includes('继续播放') || text.includes('我知道了')) {
                        lastDialogClickAt = now;
                        console.log("[enetHelper] 自动点击弹窗确认按钮: " + text);
                        try { btn.click(); } catch (_) {}
                        return;
                    }
                }
            }
        }

        ['click', 'keydown', 'scroll', 'pointerdown'].forEach(function (evt) {
            window.addEventListener(evt, function () {
                initConstantWakeOscillator();
                setupMediaSession();
                if (window._enetAudioCtx && window._enetAudioCtx.state === 'suspended') {
                    window._enetAudioCtx.resume().catch(function () {});
                }
                requestScreenWakeLock();
            }, { passive: true });
        });

        // 屏幕常亮 WakeLock API
        async function requestScreenWakeLock() {
            try {
                if ('wakeLock' in navigator && !window._screenWakeLock) {
                    window._screenWakeLock = await navigator.wakeLock.request('screen');
                    console.log("[enetHelper] 系统屏幕常亮锁 WakeLock 已激活");
                    window._screenWakeLock.addEventListener('release', function () {
                        window._screenWakeLock = null;
                    });
                }
            } catch (_) {}
        }

        // =============================================================
        // 核心突破 5：BroadcastChannel 冲突隔离 (多窗口并行学习)
        // =============================================================
        if (window.BroadcastChannel) {
            var OrigBC = window.BroadcastChannel;
            window.BroadcastChannel = function (name) {
                if (name === 'video-playback') {
                    var isolatedName = name + '__enet_isolated__' + window._tabId;
                    console.log("[enetHelper] BroadcastChannel(" + name + ") 已隔离，防止多标签冲突互踢");
                    return new OrigBC(isolatedName);
                }
                return new OrigBC(name);
            };
            window.BroadcastChannel.prototype = OrigBC.prototype;
        }

        // =============================================================
        // 核心突破 6：彻底拦截外部意外 pause 调用 (切屏/失焦绝不暂停)
        // =============================================================
        var origPause = HTMLMediaElement.prototype.pause;
        HTMLMediaElement.prototype.pause = function () {
            if (!window._masterEnabled || window._allowUserPause || window._isSeeking) {
                return origPause.apply(this, arguments);
            }
            if (!this.ended && (this.duration ? this.currentTime < this.duration - 0.8 : true)) {
                console.log("[enetHelper] 拦截后台/切屏引起的 pause 调用，强制保持播放状态");
                return;
            }
            return origPause.apply(this, arguments);
        };

        // =============================================================
        // 核心突破 7：劫持 playbackRate Setter 与倍速解锁 (支持倍速警告自动避让)
        // =============================================================
        var origDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
        if (origDesc) {
            Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
                get: function () { return origDesc.get.call(this); },
                set: function (val) {
                    if (window._enetForceNormalSpeedUntil && Date.now() < window._enetForceNormalSpeedUntil) {
                        return origDesc.set.call(this, 1.0);
                    }
                    if (window._masterEnabled && window._targetSpeed && window._targetSpeed !== 1.0) {
                        return origDesc.set.call(this, window._targetSpeed);
                    }
                    return origDesc.set.call(this, val);
                },
                configurable: true
            });
        }

        // =============================================================
        // 核心突破 8：拦截并接管 Aliplayer 构造函数
        // =============================================================
        var _aliplayer = window.Aliplayer;
        function wrapAliplayer(PlayerClass) {
            if (!PlayerClass || PlayerClass._enetWrapped) return PlayerClass;
            var Wrapped = function (options, callback) {
                console.log("[enetHelper] 检测到 Aliplayer 实例创建，注入增强参数...");
                if (options && typeof options === 'object') {
                    options.watchEndTime = 999999;
                    options.autoplay = true;
                    options.autoPause = false;
                    options.pauseOnBlur = false;
                    options.disableSeek = false;
                    if (window._targetSpeed && window._targetSpeed > 1) {
                        options.speedLevels = [
                            { key: 0.5, text: "0.5" },
                            { key: 1.0, text: "1.0" },
                            { key: 1.25, text: "1.25" },
                            { key: 1.5, text: "1.5" },
                            { key: window._targetSpeed, text: window._targetSpeed + "x" }
                        ];
                    }
                }
                var playerInst = new PlayerClass(options, function (player) {
                    window._currentAliplayer = player;
                    console.log("[enetHelper] Aliplayer 初始化成功并已被捕获");
                    try {
                        if (player.setWatchTime) player.setWatchTime(0, 999999);
                        var origPlayerPause = player.pause;
                        player.pause = function () {
                            if (!window._allowUserPause && window._masterEnabled) {
                                console.log("[enetHelper] 拦截 Aliplayer 实例发起的外部 pause() 调用");
                                return;
                            }
                            return origPlayerPause.apply(this, arguments);
                        };
                        if (typeof player.on === 'function') {
                            var lastAliResumeAt = 0;
                            player.on('pause', function () {
                                var v = document.querySelector('video');
                                if (!window._masterEnabled || window._allowUserPause || window._isSeeking) return;
                                if (v && (v.ended || (v.duration && v.currentTime >= v.duration - 0.8))) return;
                                var now = Date.now();
                                if (now - lastAliResumeAt < 800) return;
                                lastAliResumeAt = now;
                                console.log("[enetHelper] Aliplayer 内部触发 pause 事件，延迟安全唤醒 play()");
                                setTimeout(function () {
                                    if (!window._masterEnabled || window._allowUserPause || window._isSeeking) return;
                                    try { player.play(); } catch (_) {}
                                }, 180);
                            });
                        }
                    } catch (_) {}
                    if (callback) callback(player);
                });
                if (playerInst && playerInst.pause) {
                    var origInstPause = playerInst.pause;
                    playerInst.pause = function () {
                        if (!window._allowUserPause && window._masterEnabled) {
                            console.log("[enetHelper] 拦截 Aliplayer 实例发起的外部 pause() 调用");
                            return;
                        }
                        return origInstPause.apply(this, arguments);
                    };
                }
                window._currentAliplayer = playerInst;
                return playerInst;
            };
            Wrapped._enetWrapped = true;
            for (var prop in PlayerClass) {
                if (Object.prototype.hasOwnProperty.call(PlayerClass, prop)) {
                    Wrapped[prop] = PlayerClass[prop];
                }
            }
            Wrapped.prototype = PlayerClass.prototype;
            return Wrapped;
        }

        if (window.Aliplayer) {
            window.Aliplayer = wrapAliplayer(window.Aliplayer);
        } else {
            Object.defineProperty(window, 'Aliplayer', {
                get: function () { return _aliplayer; },
                set: function (val) {
                    _aliplayer = wrapAliplayer(val);
                },
                configurable: true
            });
        }

        // =============================================================
        // 核心突破 9：拦截 fetch 与 XHR 自动捕获鉴权凭证(含 refreshToken)与课程数据
        // =============================================================
        window._enetAuthToken = '';

        function saveAuthPayload(payload) {
            if (!payload || typeof payload !== 'object') return;
            var data = payload.data && typeof payload.data === 'object' ? payload.data : payload;
            var accessToken = data.accessToken || data.access_token || data.token || '';
            var refreshToken = data.refreshToken || data.refresh_token || '';
            var expiresTime = data.expiresTime || data.expires_time || data.expiresIn || 0;
            var userId = data.userId || data.user_id || '';
            if (!accessToken && !refreshToken) return;

            try {
                var existing = {};
                try { existing = JSON.parse(localStorage.getItem('enet_auth_cache') || '{}') || {}; } catch (_) {}
                var nextCache = {
                    accessToken: accessToken ? String(accessToken).replace(/^Bearer\s+/i, '').trim() : (existing.accessToken || ''),
                    refreshToken: refreshToken ? String(refreshToken).trim() : (existing.refreshToken || ''),
                    expiresTime: expiresTime ? (expiresTime < 1e12 && expiresTime > 0 && expiresTime < 86400 * 365 ? Date.now() + expiresTime * 1000 : Number(expiresTime)) : (existing.expiresTime || 0),
                    userId: userId || existing.userId || '',
                    updatedAt: Date.now()
                };
                localStorage.setItem('enet_auth_cache', JSON.stringify(nextCache));
                if (nextCache.accessToken) {
                    window._enetAuthToken = nextCache.accessToken;
                    localStorage.setItem('enet_auth_token', nextCache.accessToken);
                }
                if (nextCache.refreshToken) {
                    localStorage.setItem('enet_refresh_token', nextCache.refreshToken);
                }
                console.log("[enetHelper] 已捕获并缓存登录凭证 (含 refreshToken:", Boolean(nextCache.refreshToken), ")");
            } catch (_) {}
        }
        window._enetSaveAuthPayload = saveAuthPayload;

        function extractAndSaveToken(headers) {
            if (!headers) return;
            var auth = null;
            if (typeof headers.get === 'function') {
                auth = headers.get('Authorization') || headers.get('authorization');
            } else if (typeof headers === 'object') {
                auth = headers['Authorization'] || headers['authorization'];
            }
            if (auth && typeof auth === 'string') {
                var clean = auth.replace(/^Bearer\s+/i, '').trim();
                if (clean && clean !== 'null' && clean !== 'undefined') {
                    window._enetAuthToken = clean;
                    try { localStorage.setItem('enet_auth_token', clean); } catch (_) {}
                }
            }
        }

        var origFetch = window.fetch;
        if (origFetch) {
            window.fetch = async function () {
                try {
                    var reqInput = arguments[0];
                    var reqInit = arguments[1] || {};
                    extractAndSaveToken(reqInit.headers || (reqInput && reqInput.headers));
                } catch (_) {}

                var response = await origFetch.apply(this, arguments);
                try {
                    var url = typeof arguments[0] === 'string' ? arguments[0] : (arguments[0] && arguments[0].url) || '';
                    if (/\/(?:auth\/login|auth\/refresh-token|signInByAccount|signInByPhonePassCode|syncToken)/i.test(url)) {
                        var authClone = response.clone();
                        authClone.json().then(function (data) {
                            saveAuthPayload(data);
                        }).catch(function () {});
                    } else if (url.includes('topic-detail')) {
                        var clone = response.clone();
                        clone.json().then(function (data) {
                            if (data && data.data && data.data.courses) {
                                console.log("[enetHelper] 自动捕获到专题课程全量数据，共 " + data.data.courses.length + " 门课程");
                                var tid = data.data.topicId || (url.match(/topicId=([^&]+)/)?.[1]);
                                if (tid) {
                                    saveTopicCourses(String(tid), data.data);
                                }
                            }
                        }).catch(function () {});
                    } else if (url.includes('treeList') || url.includes('tree-list')) {
                        var clone2 = response.clone();
                        clone2.json().then(function (data) {
                            if (data && data.data) {
                                console.log("[enetHelper] 自动捕获到课时列表数据");
                                window._currentTreeList = Array.isArray(data.data) ? data.data : [];
                            }
                        }).catch(function () {});
                    }
                    // 若接口返回 HTTP 401，自动尝试使用缓存 refreshToken 静默续期
                    if (response && response.status === 401 && !url.includes('refresh-token')) {
                        if (window._enetTrySilentRefresh) {
                            window._enetTrySilentRefresh('http-401');
                        }
                    }
                } catch (_) {}
                return response;
            };
        }

        if (window.XMLHttpRequest && XMLHttpRequest.prototype.setRequestHeader) {
            var origSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
            XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
                try {
                    if (name && name.toLowerCase() === 'authorization' && value) {
                        var clean = String(value).replace(/^Bearer\s+/i, '').trim();
                        if (clean) {
                            window._enetAuthToken = clean;
                            try { localStorage.setItem('enet_auth_token', clean); } catch (_) {}
                        }
                    }
                } catch (_) {}
                return origSetRequestHeader.apply(this, arguments);
            };
        }

        // =============================================================
        // 核心突破 10：独立 Web Worker 高频后台时钟 (彻底免疫浏览器降频 + 三级卡顿自愈)
        // =============================================================
        var lastVideoSrc = '';
        var lastVideoTime = 0;
        var lastAdvanceAt = Date.now();
        var lastSoftKickAt = 0;
        var lastSeekKickAt = 0;
        var lastErrorCheckAt = 0;

        function runBackgroundWatchdogTick() {
            detectWarningToasts();
            dismissOverlayDialogs();
            setupMediaSession();

            var v = document.querySelector('video');
            if (!v) return;

            var currentSrc = v.currentSrc || v.src || '';
            if (currentSrc && currentSrc !== lastVideoSrc) {
                // 切换了新视频源，立即重置卡顿基准，避免误判卡死
                lastVideoSrc = currentSrc;
                lastVideoTime = v.currentTime || 0;
                lastAdvanceAt = Date.now();
                lastSoftKickAt = 0;
                lastSeekKickAt = 0;
            }

            if (!v._enetBound) {
                v._enetBound = true;
                origAddEventListener.call(v, 'seeking', function () { window._isSeeking = true; });
                origAddEventListener.call(v, 'seeked', function () {
                    lastVideoTime = v.currentTime || 0;
                    lastAdvanceAt = Date.now();
                    setTimeout(function () { window._isSeeking = false; }, 350);
                });
                origAddEventListener.call(v, 'pause', function () {
                    if (window._masterEnabled && !window._allowUserPause && !window._isSeeking && !v.ended) {
                        setTimeout(function () {
                            if (window._masterEnabled && !window._allowUserPause && !window._isSeeking && !v.ended && v.paused) {
                                window._studyAssistantPlay && window._studyAssistantPlay(v);
                            }
                        }, 150);
                    }
                });
                ['loadedmetadata', 'canplay', 'loadeddata', 'playing'].forEach(function (type) {
                    origAddEventListener.call(v, type, function () {
                        applyVideoMute(v);
                        setupMediaSession();
                        if (type === 'playing') {
                            lastVideoTime = v.currentTime || 0;
                            lastAdvanceAt = Date.now();
                        }
                        if (type === 'loadedmetadata' || type === 'canplay') {
                            window._studyAssistantPlay && window._studyAssistantPlay(v);
                        }
                    });
                });
                origAddEventListener.call(v, 'error', function (err) {
                    var nowErr = Date.now();
                    if (nowErr - lastErrorCheckAt < 5000) return;
                    lastErrorCheckAt = nowErr;
                    // 延迟 2s 确认不是切换课程/小节时的瞬态空 src 错误
                    setTimeout(function () {
                        if (window._enetIsNavigating) return;
                        var curV = document.querySelector('video');
                        if (!curV || !curV.error) return;
                        var code = curV.error.code || 0;
                        if (code >= 2 && (curV.currentSrc || curV.src)) {
                            console.warn("[enetHelper] 确认视频底层错误 (code=" + code + ")，准备带冷却重载...", err);
                            if (window._refreshProgressPage) {
                                window._refreshProgressPage(curV, '视频源加载异常重试');
                            }
                        }
                    }, 2000);
                });
            }

            applyVideoMute(v);

            if (!window._masterEnabled) return;

            var forceNormal = window._enetForceNormalSpeedUntil && Date.now() < window._enetForceNormalSpeedUntil;
            var targetSpeed = forceNormal ? 1.0 : parseFloat(localStorage.getItem('enet_custom_speed') || '1.0');
            if (targetSpeed && Math.abs((v.playbackRate || 1) - targetSpeed) > 0.05) {
                if (origDesc && origDesc.set) origDesc.set.call(v, targetSpeed);
                else v.playbackRate = targetSpeed;
            }

            var now = Date.now();
            var curTime = v.currentTime || 0;

            if (Math.abs(curTime - lastVideoTime) > 0.25) {
                lastVideoTime = curTime;
                lastAdvanceAt = now;
            } else if (!v.paused && !v.ended && !window._allowUserPause && !window._isSeeking &&
                !window._enetIsNavigating && v.readyState >= 1 && curTime < (v.duration || Infinity) - 1.0) {
                var stalledMs = now - lastAdvanceAt;
                var seekBlocked = window._enetSeekBlockedUntil && now < window._enetSeekBlockedUntil;

                if (stalledMs > 40000) {
                    console.warn("[enetHelper] 检测到时间轴严重卡死超过 40s (time=" + curTime.toFixed(1) + "s)，触发防死循环断点救活刷新...");
                    lastAdvanceAt = now;
                    if (window._refreshProgressPage) {
                        window._refreshProgressPage(v, '缓冲长时间卡死救活');
                    }
                } else if (stalledMs > 18000 && v.readyState >= 3 && !seekBlocked && (now - lastSeekKickAt > 12000)) {
                    // 仅在数据已就绪(readyState>=3)且未被平台警告禁止拖动时轻推一次，12s冷却绝不连发
                    lastSeekKickAt = now;
                    console.log("[enetHelper] 数据已缓冲但时间轴停滞超过 18s，执行轻推 +0.5s 踢活...");
                    window._isSeeking = true;
                    try {
                        v.currentTime = Math.min((v.duration || Infinity) - 0.5, curTime + 0.5);
                    } catch (_) {
                        window._isSeeking = false;
                    }
                    window._studyAssistantPlay && window._studyAssistantPlay(v);
                } else if (stalledMs > 8000 && (now - lastSoftKickAt > 6000)) {
                    // 轻微卡顿优先软唤醒，绝不主动修改 currentTime 以免触发平台黄色弹窗
                    lastSoftKickAt = now;
                    console.log("[enetHelper] 检测到播放短暂停滞 (" + Math.round(stalledMs / 1000) + "s, readyState=" + v.readyState + ")，执行无损软唤醒...");
                    if (window._enetAudioCtx && window._enetAudioCtx.state === 'suspended') {
                        window._enetAudioCtx.resume().catch(function () {});
                    }
                    if (window._currentAliplayer && typeof window._currentAliplayer.play === 'function') {
                        try { window._currentAliplayer.play(); } catch (_) {}
                    }
                    window._studyAssistantPlay && window._studyAssistantPlay(v);
                }
            }

            if (v.paused && !v.ended && curTime < (v.duration || 999999) - 0.8 && !window._allowUserPause && !window._isSeeking && !window._enetIsNavigating) {
                window._studyAssistantPlay && window._studyAssistantPlay(v);
            }
        }

        try {
            var workerBlob = new Blob([`
                let timer = null;
                self.onmessage = function(e) {
                    if (e.data === 'start') {
                        if (timer) clearInterval(timer);
                        timer = setInterval(function() {
                            self.postMessage('tick');
                        }, 500);
                    }
                };
            `], { type: 'application/javascript' });
            var backgroundWorker = new Worker(URL.createObjectURL(workerBlob));
            backgroundWorker.onmessage = function () {
                runBackgroundWatchdogTick();
                if (window._studyLoopTick) {
                    try { window._studyLoopTick(); } catch (_) {}
                }
            };
            backgroundWorker.postMessage('start');
            console.log("[enetHelper] 独立 Web Worker 后台不受控时钟已就绪");
        } catch (e) {
            console.warn("[enetHelper] Worker 创建异常，回退常规定时器", e);
            setInterval(function () {
                runBackgroundWatchdogTick();
                if (window._studyLoopTick) {
                    try { window._studyLoopTick(); } catch (_) {}
                }
            }, 500);
        }

        setInterval(function () {
            try {
                Object.defineProperty(document, 'hidden', { get: function () { return false; }, configurable: true });
                Object.defineProperty(document, 'visibilityState', { get: function () { return 'visible'; }, configurable: true });
                document.hasFocus = function () { return true; };
            } catch (e) {}
        }, 1500);

        console.log("[enetHelper 内核] 核心防护与注入完成");
    })();

    // 外部作用域安全转发，彻底消除 ReferenceError
    function applyVideoMute(video) {
        if (typeof window._enetApplyMute === 'function') {
            window._enetApplyMute(video);
        }
    }

    function setupMediaSession() {
        if (typeof window._enetSetupMediaSession === 'function') {
            window._enetSetupMediaSession();
        }
    }

    // =========================================================================
    // 1. 配置管理与数据持久化
    // =========================================================================
    var DEFAULT_TOPIC_ID = 'future-teacher-topic-180201';

    var config = {
        enabled: localStorage.getItem('enet_master_enabled') !== 'false',
        speed: parseFloat(localStorage.getItem('enet_custom_speed') || '1.0'),
        autoNext: localStorage.getItem('enet_auto_next') !== 'false',
        crossCourse: localStorage.getItem('enet_cross_course') !== 'false',
        autoMute: localStorage.getItem('enet_auto_mute') !== 'false',
        refreshMinutes: parseInt(localStorage.getItem('enet_refresh_minutes') || '20', 10),
        autoJumpPlay: localStorage.getItem('enet_auto_jump_play') !== 'false',
        autoLogin: localStorage.getItem('enet_auto_login') !== 'false'
    };

    // =========================================================================
    // 定时刷新与断点续播管理 (防同秒死循环 + 冷却保护 + 防止内存泄漏)
    // =========================================================================
    var lastPeriodicRefreshTime = Date.now();
    var lastReloadAttemptAt = 0;

    function refreshProgressPage(video, reason, force) {
        var now = Date.now();
        // 全局冷却：15 秒内不重复自动 reload（防止错误风暴疯狂刷新）
        if (!force && now - lastReloadAttemptAt < 15000) {
            console.log("[enetHelper] 跳过重复刷新(冷却中): " + reason);
            return false;
        }
        try {
            var cur = (video && Number.isFinite(video.currentTime)) ? Math.max(0, video.currentTime) : 0;
            var prevRaw = sessionStorage.getItem('enet_refresh_resume');
            var prev = prevRaw ? JSON.parse(prevRaw) : null;
            var retryCount = 1;
            var sameSpot = false;

            if (prev && prev.url === window.location.href && (now - (prev.timestamp || 0) < 180000)) {
                if (Math.abs((prev.rawTime != null ? prev.rawTime : prev.time) - cur) < 3.0) {
                    sameSpot = true;
                    retryCount = (prev.retryCount || 1) + 1;
                }
            }

            // 连续在同一秒卡死达到 3 次：停止自动 reload，防止无限循环播放同一秒
            if (!force && reason !== '定时刷新' && sameSpot && retryCount > 3) {
                console.warn("[enetHelper] 同一位置 (" + cur.toFixed(1) + "s) 已连续重试 " + (retryCount - 1) + " 次，停止自动刷新以防死循环！");
                sessionStorage.removeItem('enet_refresh_resume');
                showStatus('该秒位置多次卡顿，已停止自动刷新(请检查网络或手动拖动)');
                return false;
            }

            // 连续卡在同一秒第 2 次起，自动前跳 +2s 跳过坏分片/卡死帧，不再减 1s 回原地循环！
            var resumeTime = cur;
            if (reason === '定时刷新') {
                resumeTime = Math.max(0, cur - 0.5);
            } else if (sameSpot && retryCount >= 2) {
                var dur = (video && Number.isFinite(video.duration)) ? video.duration : Infinity;
                resumeTime = Math.min(dur - 1.0, cur + 2.0);
                console.warn("[enetHelper] 检测到同秒重复卡死，断点前移 +2s 避开坏帧: " + cur.toFixed(1) + "s -> " + resumeTime.toFixed(1) + "s");
            }

            var resumeData = {
                url: window.location.href,
                rawTime: cur,
                time: Math.max(0, resumeTime),
                retryCount: retryCount,
                timestamp: now,
                reason: reason || '常规刷新'
            };
            sessionStorage.setItem('enet_refresh_resume', JSON.stringify(resumeData));
            lastReloadAttemptAt = now;
            console.log("[enetHelper] 已暂存断点信息准备刷新页面: ", resumeData);
        } catch (_) {}
        window.location.reload();
        return true;
    }
    window._refreshProgressPage = refreshProgressPage;

    function restorePlaybackPosition(video) {
        if (!video || video._enetRestored) return;
        // 必须等待 metadata 就绪 (readyState >= 1) 后再恢复断点，避免与播放器初始化打架跳回同一秒
        if ((video.readyState || 0) < 1) return;
        try {
            var raw = sessionStorage.getItem('enet_refresh_resume');
            if (!raw) {
                video._enetRestored = true;
                return;
            }
            var data = JSON.parse(raw);
            var isSameUrl = !data.url || data.url === window.location.href;
            if (data && isSameUrl && (Date.now() - data.timestamp < 180000)) {
                var targetTime = Number(data.time || 0);
                if (targetTime > 0 && Math.abs((video.currentTime || 0) - targetTime) > 2) {
                    var seekBlocked = window._enetSeekBlockedUntil && Date.now() < window._enetSeekBlockedUntil;
                    if (!seekBlocked) {
                        window._isSeeking = true;
                        try {
                            video.currentTime = targetTime;
                            console.log("[enetHelper] 成功从断点恢复播放进度: " + targetTime.toFixed(1) + "s (重试#" + (data.retryCount || 1) + ", 原因: " + data.reason + ")");
                            showStatus('已恢复断点进度: ' + Math.floor(targetTime) + 's (' + data.reason + ')');
                        } catch (_) {}
                        setTimeout(function () { window._isSeeking = false; }, 600);
                    }
                }
            }
            // 保留 retryCount 供 3 分钟内同秒卡死判断使用，仅标记本次视频已消费
            if (data && Date.now() - data.timestamp > 180000) {
                sessionStorage.removeItem('enet_refresh_resume');
            }
        } catch (_) {}
        video._enetRestored = true;
    }

    function maybePeriodicRefresh(video, videoPercent) {
        if (!config.refreshMinutes || config.refreshMinutes <= 0) return;
        // 如果视频接近完播 (>= 98%)，不刷新，留给自动切节/跨课
        if (!video || video.paused || video.ended || videoPercent >= 98) return;
        var elapsedMs = Date.now() - lastPeriodicRefreshTime;
        var limitMs = config.refreshMinutes * 60 * 1000;
        if (elapsedMs >= limitMs) {
            console.log("[enetHelper] 达到定时刷新周期 (" + config.refreshMinutes + " 分钟)，执行断点平滑刷新...");
            refreshProgressPage(video, '定时刷新');
        }
    }

    function saveTopicCourses(topicId, data) {
        if (!topicId || !data || !Array.isArray(data.courses)) return;
        var simplified = {
            topicId: String(topicId),
            topicName: data.topicName || '',
            totalCourses: data.courses.length,
            updatedAt: Date.now(),
            courses: data.courses.map(function (c) {
                var progress = Number(c.learningProgress || 0);
                var isCompleted = progress >= 100 || c.learningStatus === 2 || String(c.learningStatusName || '').includes('完成');
                return {
                    id: String(c.courseId || c.id),
                    title: c.courseName || c.title || '课程',
                    hours: Number(c.hours || c.studyHours || 0),
                    progress: progress,
                    completed: isCompleted
                };
            })
        };
        try {
            localStorage.setItem('enet_topic_' + topicId, JSON.stringify(simplified));
            console.log("[enetHelper] 已保存专题课程队列: " + topicId + "，包含 " + simplified.courses.length + " 门");
        } catch (_) {}
    }

    function getTopicCourses(topicId) {
        if (!topicId) return null;
        try {
            var raw = localStorage.getItem('enet_topic_' + topicId);
            if (raw) return JSON.parse(raw);
        } catch (_) {}
        return null;
    }

    // =========================================================================
    // 2. 强力双阶启动与自动解挂播放器 (彻底攻克后台播放被暂停)
    // =========================================================================
    window._studyAssistantPlay = function (video) {
        if (!config.enabled || window._allowUserPause || window._isSeeking || video.ended) return;
        if (!video.paused && video.currentTime > 0) return;

        // 解除卡死保护：若处于 pending 超过 1.2 秒自动强制重置
        if (video._studyPlayPending && Date.now() - (video._studyPlayPendingAt || 0) > 1200) {
            video._studyPlayPending = false;
        }
        if (video._studyPlayPending) return;

        applyVideoMute(video);
        restorePlaybackPosition(video);
        setupMediaSession();

        video._studyPlayPending = true;
        video._studyPlayPendingAt = Date.now();

        try {
            var playPromise = video.play();
            if (playPromise && typeof playPromise.then === 'function') {
                playPromise.then(function () {
                    video._studyPlayPending = false;
                    applyVideoMute(video);
                    if (window._enetAudioCtx && window._enetAudioCtx.state === 'suspended') {
                        window._enetAudioCtx.resume().catch(function () {});
                    }
                    if (window._currentAliplayer && typeof window._currentAliplayer.play === 'function') {
                        try { window._currentAliplayer.play(); } catch (_) {}
                    }
                }).catch(function (err) {
                    console.warn("[enetHelper] 直接播放被Chrome策略拦截，执行静音降级强制破局: ", err);
                    video.muted = true;
                    var retryPromise = video.play();
                    if (retryPromise && typeof retryPromise.then === 'function') {
                        retryPromise.then(function () {
                            video._studyPlayPending = false;
                            setTimeout(function () { applyVideoMute(video); }, 300);
                        }).catch(function () {
                            video._studyPlayPending = false;
                        });
                    } else {
                        video._studyPlayPending = false;
                    }
                });
            } else {
                video._studyPlayPending = false;
            }
        } catch (e) {
            video._studyPlayPending = false;
        }
    };

    // =========================================================================
    // 2.5 基于网页缓存的自动登录与无感 Token 续期引擎
    // =========================================================================
    var isRefreshingToken = false;
    var lastRefreshAttemptAt = 0;
    var loginSubmitAttempts = 0;
    var loginListenerBound = false;

    function isJwtExpired(token) {
        if (!token || typeof token !== 'string') return true;
        var parts = token.split('.');
        if (parts.length !== 3) return false; // 非 JWT 令牌按未明确过期处理
        try {
            var base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            var payload = JSON.parse(atob(base64));
            if (payload && payload.exp) {
                return Date.now() >= payload.exp * 1000 - 30000;
            }
        } catch (_) {}
        return false;
    }

    function readAuthCacheFromBrowser() {
        var result = { accessToken: '', refreshToken: '', expiresTime: 0, tokenKeys: [] };
        try {
            var saved = JSON.parse(localStorage.getItem('enet_auth_cache') || '{}') || {};
            if (saved.accessToken) result.accessToken = String(saved.accessToken).replace(/^Bearer\s+/i, '').trim();
            if (saved.refreshToken) result.refreshToken = String(saved.refreshToken).trim();
            if (saved.expiresTime) result.expiresTime = Number(saved.expiresTime) || 0;
        } catch (_) {}

        function scanStorage(storage) {
            if (!storage) return;
            try {
                for (var i = 0; i < storage.length; i++) {
                    var k = storage.key(i);
                    if (!k) continue;
                    var lk = k.toLowerCase();
                    if (lk === 'enet_auth_token' || lk === 'enet_refresh_token' || lk === 'enet_auth_cache' || lk === 'enet_login_creds') continue;
                    var raw = storage.getItem(k);
                    if (!raw || typeof raw !== 'string') continue;

                    if (lk.includes('refreshtoken') || lk.includes('refresh_token') || lk.includes('refresh-token')) {
                        if (!result.refreshToken && raw.length > 8 && raw.length < 1024 && !raw.startsWith('{')) {
                            result.refreshToken = raw.replace(/^"|"$/g, '').trim();
                        }
                    } else if (lk.includes('token') || lk.includes('auth') || lk.includes('user') || lk.includes('persist')) {
                        if (raw.startsWith('ey') || raw.startsWith('Bearer ')) {
                            var clean = raw.replace(/^Bearer\s+/i, '').trim();
                            if (!result.accessToken) result.accessToken = clean;
                            result.tokenKeys.push(k);
                        } else if (raw.startsWith('{')) {
                            try {
                                var obj = JSON.parse(raw);
                                var candidate = obj.accessToken || obj.access_token || obj.token ||
                                    obj.data?.accessToken || obj.data?.token ||
                                    obj.state?.accessToken || obj.state?.token ||
                                    obj.value?.accessToken || obj.value?.token;
                                var refCand = obj.refreshToken || obj.refresh_token ||
                                    obj.data?.refreshToken || obj.state?.refreshToken ||
                                    obj.value?.refreshToken;
                                if (candidate && typeof candidate === 'string' && !result.accessToken) {
                                    result.accessToken = candidate.replace(/^Bearer\s+/i, '').trim();
                                    result.tokenKeys.push(k);
                                }
                                if (refCand && typeof refCand === 'string' && !result.refreshToken) {
                                    result.refreshToken = refCand.trim();
                                }
                            } catch (_) {}
                        }
                    }
                }
            } catch (_) {}
        }

        scanStorage(localStorage);
        scanStorage(sessionStorage);

        try {
            var refMatch = document.cookie.match(/(?:^|;\s*)(?:refreshToken|refresh_token)=([^;]+)/i);
            if (refMatch && !result.refreshToken) {
                result.refreshToken = decodeURIComponent(refMatch[1]).trim();
            }
            var tokMatch = document.cookie.match(/(?:^|;\s*)(?:ACCESS_TOKEN|accessToken|token|Authorization)=([^;]+)/i);
            if (tokMatch && !result.accessToken) {
                result.accessToken = decodeURIComponent(tokMatch[1]).replace(/^Bearer\s+/i, '').trim();
            }
        } catch (_) {}

        if (!result.accessToken) {
            try { result.accessToken = localStorage.getItem('enet_auth_token') || ''; } catch (_) {}
        }
        if (!result.refreshToken) {
            try { result.refreshToken = localStorage.getItem('enet_refresh_token') || ''; } catch (_) {}
        }

        return result;
    }

    function writeTokenBackToPlatformStorage(accessToken, refreshToken) {
        if (!accessToken) return;
        try {
            window._enetAuthToken = accessToken;
            localStorage.setItem('enet_auth_token', accessToken);
            if (refreshToken) localStorage.setItem('enet_refresh_token', refreshToken);

            var commonKeys = ['token', 'accessToken', 'ACCESS_TOKEN'];
            commonKeys.forEach(function (k) {
                if (localStorage.getItem(k) !== null) {
                    var oldVal = localStorage.getItem(k) || '';
                    if (!oldVal.startsWith('{')) {
                        localStorage.setItem(k, accessToken);
                    }
                }
            });

            // 同步写回已有 JSON 缓存对象中的 token 字段
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (!k || k.startsWith('enet_')) continue;
                var val = localStorage.getItem(k);
                if (!val || !val.startsWith('{')) continue;
                var lk = k.toLowerCase();
                if (!lk.includes('auth') && !lk.includes('token') && !lk.includes('user')) continue;
                try {
                    var obj = JSON.parse(val);
                    var touched = false;
                    ['accessToken', 'access_token', 'token'].forEach(function (f) {
                        if (Object.prototype.hasOwnProperty.call(obj, f) && typeof obj[f] === 'string') {
                            obj[f] = accessToken;
                            touched = true;
                        }
                    });
                    if (refreshToken && Object.prototype.hasOwnProperty.call(obj, 'refreshToken')) {
                        obj.refreshToken = refreshToken;
                        touched = true;
                    }
                    if (touched) localStorage.setItem(k, JSON.stringify(obj));
                } catch (_) {}
            }
        } catch (_) {}
    }

    async function trySilentTokenRefresh(triggerReason) {
        if (!config.autoLogin) return false;
        var now = Date.now();
        if (isRefreshingToken || now - lastRefreshAttemptAt < 10000) return false;
        var cache = readAuthCacheFromBrowser();
        if (!cache.refreshToken) return false;

        isRefreshingToken = true;
        lastRefreshAttemptAt = now;
        console.log('[enetHelper] 正在尝试使用缓存 refreshToken 静默续期 (触发:', triggerReason, ')...');

        var refreshUrls = [
            '/admin-api/system/auth/refresh-token?refreshToken=' + encodeURIComponent(cache.refreshToken),
            '/app-api/system/auth/refresh-token?refreshToken=' + encodeURIComponent(cache.refreshToken),
            '/admin-api/auth/refresh-token?refreshToken=' + encodeURIComponent(cache.refreshToken),
            '/app-api/auth/refresh-token?refreshToken=' + encodeURIComponent(cache.refreshToken)
        ];

        for (var i = 0; i < refreshUrls.length; i++) {
            try {
                var res = await fetch(refreshUrls[i], {
                    method: 'POST',
                    headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'tenant-id': '1' },
                    credentials: 'same-origin'
                });
                if (!res.ok) continue;
                var json = await res.json().catch(function () { return null; });
                var d = json && (json.data || json);
                var newAccess = d && (d.accessToken || d.access_token || d.token);
                if (newAccess) {
                    var newRefresh = d.refreshToken || d.refresh_token || cache.refreshToken;
                    if (window._enetSaveAuthPayload) window._enetSaveAuthPayload(json);
                    writeTokenBackToPlatformStorage(newAccess, newRefresh);
                    isRefreshingToken = false;
                    showStatus('✅ 已通过本地缓存无感恢复登录！');
                    console.log('[enetHelper] 静默续期登录成功！');
                    return true;
                }
            } catch (_) {}
        }

        isRefreshingToken = false;
        return false;
    }
    window._enetTrySilentRefresh = trySilentTokenRefresh;

    function setNativeInputValue(input, value) {
        if (!input) return;
        try {
            var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            if (setter) setter.call(input, value);
            else input.value = value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (_) {
            input.value = value;
        }
    }

    function findLoginFormElements() {
        var pwdInput = document.querySelector('input[type="password"]');
        if (!pwdInput) return null;
        var form = pwdInput.closest('form') || document;
        var userInputs = Array.from(form.querySelectorAll('input[type="text"], input[type="tel"], input[type="email"], input:not([type])')).filter(function (inp) {
            if (inp === pwdInput) return false;
            var ph = (inp.getAttribute('placeholder') || '').toLowerCase();
            var name = (inp.getAttribute('name') || '').toLowerCase();
            if (/验证码|captcha|sms|code/.test(ph + name)) return false;
            return inp.offsetParent !== null;
        });
        var userInput = userInputs[0] || null;
        var submitBtn = form.querySelector('button[type="submit"]') || Array.from(form.querySelectorAll('button')).find(function (b) {
            var t = (b.innerText || '').trim();
            return /^(登录|立即登录|登\s*录|sign\s*in|login)$/i.test(t);
        }) || null;
        var agreeCheckbox = form.querySelector('input[type="checkbox"]');
        var hasCaptcha = Boolean(form.querySelector('[class*="captcha"], [class*="verify"], img[src*="captcha"], input[placeholder*="验证码"]'));
        return { userInput: userInput, pwdInput: pwdInput, submitBtn: submitBtn, agreeCheckbox: agreeCheckbox, hasCaptcha: hasCaptcha, form: form };
    }

    function bindLoginCredentialCapture(formEls) {
        if (!formEls || loginListenerBound || !config.autoLogin) return;
        loginListenerBound = true;

        var saveCurrentCreds = function () {
            try {
                var u = (formEls.userInput && formEls.userInput.value || '').trim();
                var p = (formEls.pwdInput && formEls.pwdInput.value) || '';
                if (u && p) {
                    localStorage.setItem('enet_login_creds', JSON.stringify({
                        username: u,
                        password: p,
                        savedAt: Date.now()
                    }));
                    console.log('[enetHelper] 已在本机缓存登录账号，下次可自动登录');
                }
            } catch (_) {}
        };

        if (formEls.submitBtn) {
            formEls.submitBtn.addEventListener('click', saveCurrentCreds, true);
        }
        if (formEls.form && typeof formEls.form.addEventListener === 'function' && formEls.form !== document) {
            formEls.form.addEventListener('submit', saveCurrentCreds, true);
        }
    }

    function clearLoginCache() {
        try {
            localStorage.removeItem('enet_login_creds');
            localStorage.removeItem('enet_auth_cache');
            localStorage.removeItem('enet_auth_token');
            localStorage.removeItem('enet_refresh_token');
            window._enetAuthToken = '';
            showStatus('已清除本机自动登录缓存');
        } catch (_) {}
    }

    // =========================================================================
    // 3. 业务调度：详情页与播放页独立逻辑
    // =========================================================================
    var isNavigating = false;
    window._enetIsNavigating = false;

    function markNavigating(val) {
        isNavigating = Boolean(val);
        window._enetIsNavigating = Boolean(val);
    }

    function getQueryParam(name) {
        var match = window.location.search.match(new RegExp('[?&]' + name + '=([^&]*)'));
        return match ? decodeURIComponent(match[1]) : '';
    }

    function getCurrentTopicId() {
        var idParam = getQueryParam('id') || getQueryParam('topicId') || '';
        if (idParam.startsWith('future-teacher-topic-')) {
            return idParam.slice('future-teacher-topic-'.length);
        }
        return idParam;
    }

    function getCurrentCourseId() {
        return getQueryParam('courseId') || '';
    }

    // =========================================================================
    // 3. 全局路由与智能直达调度 (登录页/课程中心/详情页 全自动直接跳转播放页)
    // =========================================================================
    var autoJumpScheduled = false;

    function handleLoginPage() {
        var formEls = findLoginFormElements();
        var cache = readAuthCacheFromBrowser();
        var hasValidToken = Boolean(cache.accessToken) && !isJwtExpired(cache.accessToken);
        var lastWatchUrl = localStorage.getItem('enet_last_watch_url');
        var target = lastWatchUrl || ('/courses/detail/?id=' + DEFAULT_TOPIC_ID);

        // 绑定本机缓存捕获，便于后续自动登录
        if (formEls) bindLoginCredentialCapture(formEls);

        // 情况 A：缓存中仍有有效未过期 Token，或登录表单已经消失 -> 直接跳转播放页
        if (hasValidToken || !formEls) {
            if (hasValidToken) {
                writeTokenBackToPlatformStorage(cache.accessToken, cache.refreshToken);
            }
            showStatus('已检测到有效登录缓存，正在直达播放页面...');
            if (!isNavigating && config.autoJumpPlay) {
                markNavigating(true);
                setTimeout(function () {
                    window.location.replace(target);
                }, 600);
            }
            return;
        }

        if (!config.autoLogin) {
            showStatus('自动登录已关闭，请手动登录');
            return;
        }

        // 情况 B：Token 已失效，优先尝试用缓存 refreshToken 无感续期登录
        if (cache.refreshToken && !isRefreshingToken && Date.now() - lastRefreshAttemptAt >= 10000) {
            showStatus('检测到缓存凭证，正在无感续期登录…');
            trySilentTokenRefresh('login-page').then(function (ok) {
                if (ok && !isNavigating) {
                    markNavigating(true);
                    setTimeout(function () {
                        window.location.replace(target);
                    }, 500);
                }
            });
            return;
        }

        // 情况 C：使用本机缓存的账号密码或浏览器自动填充值自动登录
        if (loginSubmitAttempts >= 2) {
            showStatus('自动登录已达上限(2次)，请手动检查或完成验证码');
            return;
        }

        var creds = null;
        try { creds = JSON.parse(localStorage.getItem('enet_login_creds') || 'null'); } catch (_) {}

        var uVal = (formEls.userInput && formEls.userInput.value || '').trim();
        var pVal = (formEls.pwdInput && formEls.pwdInput.value) || '';

        if ((!uVal || !pVal) && creds && creds.username && creds.password) {
            if (formEls.userInput && !uVal) setNativeInputValue(formEls.userInput, creds.username);
            if (formEls.pwdInput && !pVal) setNativeInputValue(formEls.pwdInput, creds.password);
            uVal = creds.username;
            pVal = creds.password;
        }

        if (uVal && pVal) {
            if (formEls.agreeCheckbox && !formEls.agreeCheckbox.checked) {
                try { formEls.agreeCheckbox.click(); } catch (_) {}
            }
            if (formEls.hasCaptcha) {
                showStatus('已自动填充缓存账号，请手动完成验证码后登录');
                return;
            }
            if (formEls.submitBtn && !formEls.submitBtn.disabled) {
                loginSubmitAttempts++;
                showStatus('正在使用本机缓存自动登录 (第 ' + loginSubmitAttempts + ' 次)…');
                setTimeout(function () {
                    try { formEls.submitBtn.click(); } catch (_) {}
                }, 600);
            }
        } else {
            showStatus('等待首次手动登录 (登录后将自动缓存免重复登录)');
        }
    }

    var centerJumpScheduled = false;

    function handleCoursesCenterPage() {
        // 获取所有可能是课程或专题的卡片与链接
        var linkSelector = 'a[href*="/courses/detail"], a[href*="/courses/watch"], a[href*="courseId="], a[href*="topicId="]';
        var links = Array.from(document.querySelectorAll(linkSelector));

        // 过滤掉导航栏、菜单、页脚等非主体区域链接
        var courseLinks = links.filter(function (a) {
            if (a.closest('header, nav, footer, .ant-layout-header, .navbar, .menu')) return false;
            var href = a.getAttribute('href') || '';
            return href.includes('/courses/detail') || href.includes('/courses/watch') || href.includes('courseId=') || href.includes('topicId=');
        });

        if (courseLinks.length === 0) {
            // 宽泛兜底：扫描主内容区域的所有卡片链接
            var anyCards = Array.from(document.querySelectorAll('main a, .content a, [class*="course"] a, [class*="list"] a'));
            courseLinks = anyCards.filter(function (a) {
                var href = a.getAttribute('href') || '';
                return /courses\/(detail|watch|\d+|[a-zA-Z0-9-]+)/.test(href) && !href.endsWith('/courses') && !href.endsWith('/courses/');
            });
        }

        if (courseLinks.length === 0) {
            showStatus('正在智能扫描页面中的课程列表…');
            return;
        }

        // 解析并去重课程信息
        var courseMap = new Map();
        courseLinks.forEach(function (a) {
            var href = a.getAttribute('href') || '';
            var cleanHref = href.split('#')[0];
            if (!cleanHref) return;

            // 寻找卡片最外层容器
            var card = a.closest('.ant-card, [class*="card"], [class*="item"], li, tr') || a;
            var cardText = (card.innerText || '').replace(/\s+/g, ' ').trim();

            // 提取课程标题
            var titleEl = card.querySelector('h1, h2, h3, h4, h5, h6, [class*="title"], [class*="name"]') || a;
            var title = (titleEl.innerText || a.getAttribute('title') || '').trim();
            if (!title || title.length < 2 || title === '去学习' || title === '继续学习' || title === '详情') {
                title = (a.innerText || '').trim() || '未命名课程';
            }

            // 完成状态智能判定
            var hasCompletedWord = /已完成|100%|已通过|已结业|已学完/.test(cardText);
            var hasUncompletedWord = /未完成|未开始|进行中|学习中|继续学习|去学习|开始学习/.test(cardText);

            var isCompleted = false;
            if (hasCompletedWord && !hasUncompletedWord) {
                isCompleted = true;
            }

            // 状态优先级判定：进行中(正在学) > 未开始 > 其他
            var isLearning = /学习中|进行中|继续学习|已学/.test(cardText) && !isCompleted;
            var isUnstarted = /未开始|开始学习|去学习|0%/.test(cardText) && !isCompleted;

            var key = cleanHref;
            if (!courseMap.has(key) || (!courseMap.get(key).title && title)) {
                courseMap.set(key, {
                    href: cleanHref,
                    title: title,
                    cardText: cardText,
                    completed: isCompleted,
                    isLearning: isLearning,
                    isUnstarted: isUnstarted,
                    element: a
                });
            }
        });

        var allCourses = Array.from(courseMap.values());
        if (allCourses.length === 0) return;

        // 区分已完成与未完成
        var uncompleted = allCourses.filter(function (c) { return !c.completed; });
        var completed = allCourses.filter(function (c) { return c.completed; });

        // 对未完成课程排序：进行中排在最前，其次是未开始
        uncompleted.sort(function (a, b) {
            if (a.isLearning && !b.isLearning) return -1;
            if (!a.isLearning && b.isLearning) return 1;
            if (a.isUnstarted && !b.isUnstarted) return -1;
            if (!a.isUnstarted && b.isUnstarted) return 1;
            return 0;
        });

        var targetCourse = uncompleted[0];

        // 注入课程中心控制与提示横幅
        injectCoursesCenterBanner(allCourses, uncompleted, completed, targetCourse);

        updateUI(0, 0, '课程中心', '共 ' + allCourses.length + ' 门 · 待学 ' + uncompleted.length + ' 门');

        // 全部课程已学完
        if (uncompleted.length === 0) {
            showStatus('🏆 课程中心全部 ' + allCourses.length + ' 门课程已全部学完！');
            return;
        }

        // 存在未完成课程，执行自动寻路与秒进学习
        if (config.autoJumpPlay && !isNavigating && !centerJumpScheduled && targetCourse) {
            if (sessionStorage.getItem('enet_cancel_center_jump') === 'true') {
                showStatus('自动进入已手动暂停 · 点击横幅按钮可随时继续');
                return;
            }

            centerJumpScheduled = true;
            var countdown = 2;
            showStatus('🎯 锁定未完课程:《' + targetCourse.title + '》，' + countdown + '秒后自动进入学习...');

            var countdownInterval = setInterval(function () {
                countdown--;
                if (sessionStorage.getItem('enet_cancel_center_jump') === 'true') {
                    clearInterval(countdownInterval);
                    centerJumpScheduled = false;
                    showStatus('已取消自动进入课程');
                    return;
                }
                if (countdown > 0) {
                    showStatus('🎯 锁定未完课程:《' + targetCourse.title + '》，' + countdown + '秒后自动进入学习...');
                } else {
                    clearInterval(countdownInterval);
                    if (!isNavigating) {
                        markNavigating(true);
                        showStatus('正在自动进入课程: ' + targetCourse.title);
                        console.log("[enetHelper] 智能扫描选中未完成课程，自动跳转进入: ", targetCourse);
                        window.location.href = targetCourse.href;
                    }
                }
            }, 1000);
        }
    }

    function injectCoursesCenterBanner(allCourses, uncompleted, completed, targetCourse) {
        if (document.getElementById('enet-course-center-banner')) return;

        var container = document.querySelector('main, .content, #content, .ant-layout-content, body');
        if (!container) return;

        var banner = document.createElement('div');
        banner.id = 'enet-course-center-banner';
        banner.style.cssText = 'margin: 16px 20px; padding: 14px 18px; background: linear-gradient(135deg, #0284c7, #0369a1); border-radius: 12px; color: #fff; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; box-shadow: 0 6px 18px rgba(2, 132, 199, 0.28); z-index: 1000; position: relative; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;';

        var titleSpan = document.createElement('div');
        titleSpan.style.cssText = 'min-width: 260px; flex: 1;';
        titleSpan.innerHTML = '<strong style="font-size: 14px; display: block; margin-bottom: 3px;">⚡ 课程中心多课程智能扫描助手已就绪</strong><span style="font-size: 12px; opacity: 0.95;">已扫描到 <b>' + allCourses.length + '</b> 门课程（待学习 <b>' + uncompleted.length + '</b> 门 · 已完成 <b>' + completed.length + '</b> 门）' + (targetCourse ? '。当前锁定未完课程: 《<b>' + targetCourse.title + '</b>》' : '。所有课程已全部学完！') + '</span>';

        var btnGroup = document.createElement('div');
        btnGroup.style.cssText = 'display: flex; gap: 8px; align-items: center;';

        if (targetCourse) {
            // 按钮 1：暂停/恢复自动跳转
            var cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            var isCancelled = sessionStorage.getItem('enet_cancel_center_jump') === 'true';
            cancelBtn.innerText = isCancelled ? '▶ 恢复自动进入' : '⏸ 暂停自动跳转';
            cancelBtn.style.cssText = 'padding: 8px 12px; background: rgba(255,255,255,0.18); border: 1px solid rgba(255,255,255,0.4); color: #fff; font-weight: 600; font-size: 12px; border-radius: 6px; cursor: pointer; white-space: nowrap; transition: all 0.15s;';
            cancelBtn.onclick = function () {
                var currentCancel = sessionStorage.getItem('enet_cancel_center_jump') === 'true';
                if (currentCancel) {
                    sessionStorage.removeItem('enet_cancel_center_jump');
                    cancelBtn.innerText = '⏸ 暂停自动跳转';
                    centerJumpScheduled = false;
                    showStatus('已恢复自动进入未完课程');
                } else {
                    sessionStorage.setItem('enet_cancel_center_jump', 'true');
                    cancelBtn.innerText = '▶ 恢复自动进入';
                    showStatus('已暂停自动跳转，您可在此页面自主选课');
                }
            };

            // 按钮 2：立即进入学习
            var startBtn = document.createElement('button');
            startBtn.type = 'button';
            startBtn.innerText = '🚀 立即进入继续学习';
            startBtn.style.cssText = 'padding: 8px 16px; background: #fff; color: #0284c7; font-weight: 700; font-size: 13px; border: none; border-radius: 6px; cursor: pointer; white-space: nowrap; transition: transform 0.15s; box-shadow: 0 2px 8px rgba(0,0,0,0.1);';
            startBtn.onclick = function () {
                showStatus('正在进入课程: ' + targetCourse.title);
                window.location.href = targetCourse.href;
            };

            btnGroup.appendChild(cancelBtn);
            btnGroup.appendChild(startBtn);
        }

        banner.appendChild(titleSpan);
        banner.appendChild(btnGroup);

        if (container.firstChild) {
            container.insertBefore(banner, container.firstChild);
        } else {
            container.appendChild(banner);
        }
    }

    // 主巡检定时调度 (前台 600ms 定时器 + 后台由 Worker 驱动双保险)
    function studyLoop() {
        createUI();

        var pathname = window.location.pathname;

        if (pathname.includes('/login') || (pathname === '/' && document.querySelector('input[type="password"]'))) {
            handleLoginPage();
        } else if (pathname.includes('/courses/watch')) {
            handleWatchPage();
        } else if (pathname.includes('/courses/detail')) {
            handleDetailPage();
        } else if (pathname.startsWith('/courses') || pathname === '/' || pathname === '') {
            handleCoursesCenterPage();
        }
    }
    window._studyLoopTick = studyLoop;
    setInterval(studyLoop, 600);

    // =========================================================================
    // 3.1 专题课程目录页处理逻辑 (/courses/detail)
    // =========================================================================
    function handleDetailPage() {
        var topicId = getCurrentTopicId() || DEFAULT_TOPIC_ID;

        var courseLinks = Array.from(document.querySelectorAll('a[href*="/courses/watch"]'));
        if (courseLinks.length > 0) {
            var cached = getTopicCourses(topicId);
            var courses = courseLinks.map(function (a) {
                var href = a.getAttribute('href') || '';
                var m = href.match(/courseId=([^&]+)/);
                var cid = m ? decodeURIComponent(m[1]) : '';
                var titleEl = a.querySelector('h4');
                var title = titleEl ? titleEl.innerText.trim() : '课程';
                var statusEl = a.querySelector('strong');
                var statusText = statusEl ? statusEl.innerText.trim() : '';
                var isCompleted = statusText.includes('已完成');
                return {
                    id: cid,
                    title: title,
                    completed: isCompleted,
                    statusText: statusText
                };
            }).filter(function (c) { return Boolean(c.id); });

            if (courses.length > 0 && (!cached || cached.courses.length !== courses.length)) {
                saveTopicCourses(topicId, {
                    topicId: topicId,
                    topicName: document.querySelector('h1')?.innerText?.trim() || '专题课程',
                    courses: courses
                });
            }

            var uncompleted = courses.filter(function (c) { return !c.completed; });
            var targetCourse = uncompleted[0] || courses[0];

            injectDetailStartButton(topicId, courses, targetCourse);

            // 核心重点：如果开启了自动进播放页且未在导航中，自动秒进播放！
            if (config.autoJumpPlay && !isNavigating && !autoJumpScheduled && targetCourse) {
                autoJumpScheduled = true;
                showStatus('⚡ 自动寻路就绪，即将进入播放页: ' + targetCourse.title);
                setTimeout(function () {
                    if (sessionStorage.getItem('enet_cancel_autojump') === 'true') {
                        sessionStorage.removeItem('enet_cancel_autojump');
                        autoJumpScheduled = false;
                        return;
                    }
                    markNavigating(true);
                    window.location.href = '/courses/watch?courseId=' + encodeURIComponent(targetCourse.id) + '&topicId=' + encodeURIComponent(topicId);
                }, 800);
            }
        }

        var completedCount = 0;
        var totalCount = 0;
        var info = getTopicCourses(topicId);
        if (info && info.courses) {
            totalCount = info.courses.length;
            completedCount = info.courses.filter(function (c) { return c.completed; }).length;
        }

        updateUI(0, 0, '专题目录', '共 ' + totalCount + ' 门 · 已完成 ' + completedCount + ' 门');
    }

    function injectDetailStartButton(topicId, courses, targetCourse) {
        if (document.getElementById('enet-auto-start-banner')) return;
        var headerSection = document.querySelector('main h2')?.parentElement;
        if (!headerSection) return;

        var uncompleted = courses.filter(function (c) { return !c.completed; });
        if (!targetCourse) targetCourse = uncompleted[0] || courses[0];

        var banner = document.createElement('div');
        banner.id = 'enet-auto-start-banner';
        banner.style.cssText = 'margin-top: 14px; padding: 14px 18px; background: linear-gradient(135deg, #0284c7, #0369a1); border-radius: 12px; color: #fff; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; box-shadow: 0 6px 18px rgba(2, 132, 199, 0.25);';

        var titleSpan = document.createElement('div');
        titleSpan.style.cssText = 'min-width: 240px; flex: 1;';
        titleSpan.innerHTML = '<strong style="font-size: 14px; display: block; margin-bottom: 3px;">⚡ 学习播放与知识库助手已就绪</strong><span style="font-size: 12px; opacity: 0.92;">本专题共 ' + courses.length + ' 门课程（待学 ' + uncompleted.length + ' 门）。助手已配置为开页全自动进入播放页！</span>';

        var btnGroup = document.createElement('div');
        btnGroup.style.cssText = 'display: flex; gap: 8px; align-items: center;';

        // 按钮 1：一键导出全专题大纲与题库
        var exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.innerHTML = '📚 导出全题库大纲(含未选)';
        exportBtn.title = '导出官方结构化大纲、核心题库与知识点';
        exportBtn.style.cssText = 'padding: 8px 12px; background: rgba(255,255,255,0.18); border: 1px solid rgba(255,255,255,0.4); color: #fff; font-weight: 700; font-size: 13px; border-radius: 6px; cursor: pointer; white-space: nowrap; transition: all 0.15s;';
        exportBtn.onmouseover = function () { exportBtn.style.background = 'rgba(255,255,255,0.28)'; };
        exportBtn.onmouseout = function () { exportBtn.style.background = 'rgba(255,255,255,0.18)'; };
        exportBtn.onclick = function () { openExportModal(topicId); };

        // 按钮 2：批量下载全专题视频
        var videoBtn = document.createElement('button');
        videoBtn.type = 'button';
        videoBtn.innerHTML = '📥 批量下载全课视频(含未选)';
        videoBtn.title = '批量提取视频直链，提供大文件断点续传脚本与排队下载';
        videoBtn.style.cssText = 'padding: 8px 12px; background: rgba(255,255,255,0.18); border: 1px solid rgba(255,255,255,0.4); color: #fff; font-weight: 700; font-size: 13px; border-radius: 6px; cursor: pointer; white-space: nowrap; transition: all 0.15s;';
        videoBtn.onmouseover = function () { videoBtn.style.background = 'rgba(255,255,255,0.28)'; };
        videoBtn.onmouseout = function () { videoBtn.style.background = 'rgba(255,255,255,0.18)'; };
        videoBtn.onclick = function () { openVideoDownloadModal(topicId); };

        // 按钮 3：一键开启跨课连播
        var startBtn = document.createElement('button');
        startBtn.type = 'button';
        startBtn.innerText = uncompleted.length > 0 ? '🚀 立即进入播放' : '🔄 重新自动播放全部';
        startBtn.style.cssText = 'padding: 8px 16px; background: #fff; color: #0284c7; font-weight: 700; font-size: 13px; border: none; border-radius: 6px; cursor: pointer; white-space: nowrap; transition: transform 0.15s; box-shadow: 0 2px 8px rgba(0,0,0,0.1);';
        startBtn.onmouseover = function () { startBtn.style.transform = 'scale(1.03)'; };
        startBtn.onmouseout = function () { startBtn.style.transform = 'scale(1)'; };
        startBtn.onclick = function () {
            if (!targetCourse) return;
            showStatus('正在跳转至课程: ' + targetCourse.title);
            window.location.href = '/courses/watch?courseId=' + encodeURIComponent(targetCourse.id) + '&topicId=' + encodeURIComponent(topicId);
        };

        btnGroup.appendChild(exportBtn);
        btnGroup.appendChild(videoBtn);
        btnGroup.appendChild(startBtn);

        banner.appendChild(titleSpan);
        banner.appendChild(btnGroup);
        headerSection.appendChild(banner);
    }

    // =========================================================================
    // 3.2 视频播放页处理逻辑 (/courses/watch)
    // =========================================================================
    function handleWatchPage() {
        var video = document.querySelector('video');
        var topicId = getCurrentTopicId();
        var courseId = getCurrentCourseId();

        // 实时记录最新播放地址，供登录页与课程中心秒跳直达
        if (courseId || topicId) {
            try {
                localStorage.setItem('enet_last_watch_url', window.location.href);
                localStorage.setItem('enet_last_topic_id', topicId || '');
                localStorage.setItem('enet_last_course_id', courseId || '');
                localStorage.setItem('enet_last_watch_at', String(Date.now()));
            } catch (_) {}
        }

        if (topicId && !getTopicCourses(topicId)) {
            fetchTopicCoursesDirectly(topicId);
        }

        if (!video) {
            showStatus('等待课程视频加载…');
            updateUI(0, 0, '视频加载中', '正在载入');
            return;
        }

        restorePlaybackPosition(video);

        if (!isNavigating && config.enabled) {
            window._studyAssistantPlay(video);
        }

        var duration = video.duration || 0;
        var curTime = video.currentTime || 0;
        var videoPercent = duration > 0 ? (curTime / duration) * 100 : 0;

        maybePeriodicRefresh(video, videoPercent);

        var lessonButtons = Array.from(document.querySelectorAll('button[data-lesson-index]'));
        var currentIndex = -1;
        var activeLessonBtn = null;

        for (var i = 0; i < lessonButtons.length; i++) {
            var btn = lessonButtons[i];
            if (btn.className.includes('border-primary') || btn.className.includes('ring-primary') || btn.querySelector('.text-primary')) {
                currentIndex = i;
                activeLessonBtn = btn;
                break;
            }
        }

        var currentLessonTitle = activeLessonBtn ? (activeLessonBtn.querySelector('h4')?.innerText || '第 ' + (currentIndex + 1) + ' 节') : '课程视频';
        var progressStr = (currentIndex >= 0 && lessonButtons.length > 0)
            ? '小节 ' + (currentIndex + 1) + '/' + lessonButtons.length
            : '';

        updateUI(videoPercent, 0, currentLessonTitle, progressStr);

        var playbackLabel = document.getElementById('hud-playback-label');
        if (playbackLabel) playbackLabel.textContent = video.paused ? '继续播放' : '暂停视频';

        if (window._allowUserPause) {
            showStatus('已手动暂停');
        } else if (!video.paused) {
            var refreshTip = '';
            if (config.refreshMinutes > 0) {
                var leftMin = Math.max(1, Math.round((config.refreshMinutes * 60 * 1000 - (Date.now() - lastPeriodicRefreshTime)) / 60000));
                refreshTip = ' · ' + leftMin + 'm后定时刷新';
            }
            showStatus('后台常态播放中 · 切换标签/最小化不中断' + refreshTip);
        }

        if ((videoPercent >= 99.2 || video.ended) && config.autoNext && !isNavigating) {
            markNavigating(true);
            console.log("[enetHelper] 视频已播放完毕，准备自动进入下一节或下一课...");
            handleLessonEnding(video, currentIndex, lessonButtons, topicId, courseId);
        }
    }

    function fetchTopicCoursesDirectly(topicId) {
        if (!topicId) return;
        var cleanId = topicId.replace(/^future-teacher-topic-/, '');
        var candidates = [
            '/app-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId),
            '/app-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(topicId),
            '/admin-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId),
            '/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId)
        ];
        safeFetchJson(candidates).then(function (json) {
            if (json && json.data && json.data.courses) {
                saveTopicCourses(topicId, json.data);
            }
        }).catch(function () {});
    }

    // =========================================================================
    // 3.3 小节切换与跨课自动跳转
    // =========================================================================
    function handleLessonEnding(video, currentIndex, lessonButtons, topicId, courseId) {
        showStatus('小节已学完，等待平台进度同步保存(1.5s)...');

        setTimeout(function () {
            if (currentIndex >= 0 && currentIndex < lessonButtons.length - 1) {
                var nextBtn = lessonButtons[currentIndex + 1];
                if (nextBtn) {
                    var nextTitle = nextBtn.querySelector('h4')?.innerText || '下一节';
                    showStatus('正在自动切换至: ' + nextTitle);
                    console.log("[enetHelper] 切换到下一小节: ", currentIndex + 1);
                    nextBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    nextBtn.click();

                    setTimeout(function () {
                        markNavigating(false);
                        var v = document.querySelector('video');
                        if (v) {
                            applyVideoMute(v);
                            if (config.speed) v.playbackRate = config.speed;
                            v.play().catch(function () {});
                        }
                    }, 2000);
                    return;
                }
            }

            console.log("[enetHelper] 当前课程所有小节已播完，开始执行跨课连播逻辑...");
            handleCrossCourseNext(topicId, courseId);
        }, 1500);
    }

    function handleCrossCourseNext(topicId, currentCourseId) {
        if (!config.crossCourse) {
            showStatus('本课程已全部学完 (跨课连播已关闭)');
            markNavigating(false);
            return;
        }

        if (!topicId) {
            showStatus('本课程已学完，未检测到专题编号，无法自动跨课');
            markNavigating(false);
            return;
        }

        var topicInfo = getTopicCourses(topicId);
        if (!topicInfo || !topicInfo.courses || topicInfo.courses.length === 0) {
            showStatus('正在返回专题目录页选择下一门课程...');
            setTimeout(function () {
                window.location.href = '/courses/detail/?id=future-teacher-topic-' + encodeURIComponent(topicId);
            }, 2500);
            return;
        }

        var courses = topicInfo.courses;
        var curIdx = courses.findIndex(function (c) { return String(c.id) === String(currentCourseId); });

        if (curIdx >= 0) {
            courses[curIdx].completed = true;
            saveTopicCourses(topicId, topicInfo);
        }

        var nextCourse = null;
        if (curIdx >= 0) {
            nextCourse = courses.slice(curIdx + 1).find(function (c) { return !c.completed; });
        }
        if (!nextCourse) {
            nextCourse = courses.find(function (c) { return !c.completed; });
        }

        if (nextCourse) {
            showStatus('🎉 当前课程学完！3秒后自动跨课进入:《' + nextCourse.title + '》...');
            setTimeout(function () {
                window.location.href = '/courses/watch?courseId=' + encodeURIComponent(nextCourse.id) + '&topicId=' + encodeURIComponent(topicId);
            }, 3000);
        } else {
            showStatus('🏆 恭喜！本专题全部 ' + courses.length + ' 门课程已全部学完！');
            markNavigating(false);
            setTimeout(function () {
                alert('【恭喜】本专题全部课程已全部学满！正在返回专题详情页…');
                window.location.href = '/courses/detail/?id=future-teacher-topic-' + encodeURIComponent(topicId);
            }, 2500);
        }
    }

    // =========================================================================
    // 4. 悬浮控制面板 (HUD UI)
    // =========================================================================
    function createUI() {
        if (document.getElementById('enet-assistant-hud')) return;

        var hud = document.createElement('div');
        hud.id = 'enet-assistant-hud';

        var isCollapsed = localStorage.getItem('enet_hud_collapsed') === 'true';

        hud.innerHTML = `
            <!-- 折叠悬浮图标 -->
            <div id="hud-collapsed-view" role="button" tabindex="0" aria-label="展开播放助手" style="display: ${isCollapsed ? 'flex' : 'none'};" title="点击展开学习助手面板">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polygon points="5 3 19 12 5 21 5 3"></polygon>
                </svg>
            </div>

            <!-- 完整面板主体 -->
            <div id="hud-expanded-view" style="display: ${isCollapsed ? 'none' : 'block'}; position: relative; width: 280px;">
                <div style="background: #ffffff; border: 1px solid #e0e7ff; border-radius: 14px; padding: 13px; box-shadow: 0 12px 30px -5px rgba(2, 132, 199, 0.22); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                    <!-- 顶部标题与拖动手柄 -->
                    <div id="hud-drag-handle" style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; cursor: grab;" title="按住拖拽移动面板">
                        <div style="display: flex; align-items: center; gap: 6px;">
                            <span style="font-weight: 800; font-size: 13px; color: #0284c7; letter-spacing: -0.2px;">高校网培助手</span>
                            <span style="font-size: 10px; background: #e0f2fe; color: #0369a1; padding: 1px 5px; border-radius: 4px; font-weight: 600;">V1.6</span>
                        </div>
                        <div style="display: flex; gap: 5px; align-items: center;">
                            <button id="btn-master-toggle" style="padding: 2px 8px; border-radius: 5px; font-size: 11px; cursor: pointer; border: none; background: ${config.enabled ? '#0284c7' : '#94a3b8'}; color: #fff; font-weight: 600;">
                                ${config.enabled ? '接管中' : '已暂停'}
                            </button>
                            <button id="btn-collapse" aria-label="收起面板" style="padding: 2px 6px; border-radius: 5px; font-size: 11px; cursor: pointer; border: 1px solid #e2e8f0; background: #f8fafc; color: #475569;" title="收起面板">
                                ✕
                            </button>
                        </div>
                    </div>

                    <!-- 课程/小节状态信息 -->
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                        <span id="hud-course-name" style="font-size: 11px; color: #1e293b; font-weight: 700; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">检测中…</span>
                        <span id="hud-pct-badge" style="background: #10b981; color: #fff; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 600;">0%</span>
                    </div>

                    <!-- 状态说明栏 -->
                    <div id="hud-status" role="status" style="font-size: 11px; color: #64748b; margin-bottom: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">正在初始化…</div>

                    <!-- 进度条轨道 -->
                    <div id="hud-progress-track" style="height: 4px; background: #f1f5f9; border-radius: 999px; overflow: hidden; margin-bottom: 8px;">
                        <div id="hud-progress-fill" style="width: 0%; height: 100%; background: #0284c7; transition: width 0.2s;"></div>
                    </div>

                    <!-- 快捷播放/暂停控制 -->
                    <button id="btn-playback-toggle" type="button" style="display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 6px; margin-bottom: 8px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 6px; color: #0284c7; font-size: 11px; font-weight: 700; cursor: pointer;">
                        <span id="hud-playback-label">${window._allowUserPause ? '继续播放' : '暂停视频'}</span>
                    </button>

                    <!-- 倍速调节模块 -->
                    <div style="background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 6px; padding: 7px; margin-bottom: 6px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                            <span style="font-size: 11px; color: #475569; font-weight: 600;">播放倍速:</span>
                            <div style="display: flex; align-items: center; gap: 3px;">
                                <input id="input-speed" type="number" step="0.25" min="0.5" max="4.0" value="${config.speed}" style="width: 44px; padding: 1px 3px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 11px; text-align: center; font-weight: 700; color: #0284c7;">
                                <span style="font-size: 11px; color: #64748b;">x</span>
                            </div>
                        </div>
                        <div style="display: flex; gap: 4px;">
                            <button class="btn-preset-speed" data-rate="1.0" style="flex: 1; padding: 3px 0; font-size: 10px; border: 1px solid #e2e8f0; border-radius: 4px; cursor: pointer; background: #fff; color: #334155;">1.0x</button>
                            <button class="btn-preset-speed" data-rate="1.25" style="flex: 1; padding: 3px 0; font-size: 10px; border: 1px solid #e2e8f0; border-radius: 4px; cursor: pointer; background: #fff; color: #334155;">1.25x</button>
                            <button class="btn-preset-speed" data-rate="1.5" style="flex: 1; padding: 3px 0; font-size: 10px; border: 1px solid #e2e8f0; border-radius: 4px; cursor: pointer; background: #fff; color: #334155;">1.5x</button>
                            <button class="btn-preset-speed" data-rate="2.0" style="flex: 1; padding: 3px 0; font-size: 10px; border: 1px solid #e2e8f0; border-radius: 4px; cursor: pointer; background: #fff; color: #334155;">2.0x</button>
                        </div>
                    </div>

                    <!-- 定时刷新模块 (防止长时间缓冲卡死与内存泄漏) -->
                    <div style="background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 6px; padding: 6px 7px; margin-bottom: 8px;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-size: 11px; color: #475569; font-weight: 600;">定时刷新防卡:</span>
                            <select id="select-refresh-minutes" style="padding: 1px 4px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 11px; color: #0284c7; font-weight: 600; background: #fff; cursor: pointer;">
                                <option value="0" ${config.refreshMinutes === 0 ? 'selected' : ''}>已关闭</option>
                                <option value="10" ${config.refreshMinutes === 10 ? 'selected' : ''}>10 分钟</option>
                                <option value="20" ${config.refreshMinutes === 20 ? 'selected' : ''}>20 分钟 (推荐)</option>
                                <option value="30" ${config.refreshMinutes === 30 ? 'selected' : ''}>30 分钟</option>
                                <option value="45" ${config.refreshMinutes === 45 ? 'selected' : ''}>45 分钟</option>
                            </select>
                        </div>
                    </div>

                    <!-- 开关控制行 1 (小节连播 / 跨课连播 / 开页秒跳) -->
                    <div style="display: flex; gap: 4px; margin-bottom: 5px;">
                        <button id="btn-toggle-next" style="flex: 1; padding: 5px 2px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.autoNext ? '#e0f2fe' : '#f8fafc'}; color: ${config.autoNext ? '#0369a1' : '#64748b'}; font-weight: 600;">
                            小节连播: ${config.autoNext ? '开' : '关'}
                        </button>
                        <button id="btn-toggle-cross" style="flex: 1; padding: 5px 2px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.crossCourse ? '#e0f2fe' : '#f8fafc'}; color: ${config.crossCourse ? '#0369a1' : '#64748b'}; font-weight: 600;">
                            跨课连播: ${config.crossCourse ? '开' : '关'}
                        </button>
                        <button id="btn-toggle-autojump" style="flex: 1.1; padding: 5px 2px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.autoJumpPlay ? '#e0f2fe' : '#f8fafc'}; color: ${config.autoJumpPlay ? '#0369a1' : '#64748b'}; font-weight: 600;" title="打开任意课程列表或登录页自动秒跳入播放页">
                            开页直达: ${config.autoJumpPlay ? '开' : '关'}
                        </button>
                    </div>

                    <!-- 开关控制行 1.5 (缓存自动登录 / 清除登录缓存) -->
                    <div style="display: flex; gap: 4px; margin-bottom: 5px;">
                        <button id="btn-toggle-autologin" style="flex: 1.4; padding: 5px 4px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.autoLogin ? '#dcfce7' : '#f8fafc'}; color: ${config.autoLogin ? '#15803d' : '#64748b'}; font-weight: 600;" title="根据网页缓存的 Token/refreshToken 或账号自动登录，免每次重复登录">
                            自动登录: ${config.autoLogin ? '开' : '关'}
                        </button>
                        <button id="btn-clear-login-cache" style="flex: 1; padding: 5px 4px; font-size: 10px; border: 1px solid #fed7aa; border-radius: 5px; cursor: pointer; background: #fff7ed; color: #c2410c; font-weight: 600;" title="清除本机保存的自动登录缓存与账号">
                            清登录缓存
                        </button>
                    </div>

                    <!-- 开关控制行 2 (静音 / 画中画 / 手动切集) -->
                    <div style="display: flex; gap: 4px; margin-bottom: 6px;">
                        <button id="btn-toggle-mute" style="flex: 0.9; padding: 5px 2px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.autoMute ? '#dcfce7' : '#fee2e2'}; color: ${config.autoMute ? '#15803d' : '#b91c1c'}; font-weight: 600;" title="切换播放器原生静音">
                            静音: ${config.autoMute ? '开' : '关'}
                        </button>
                        <button id="btn-toggle-pip" style="flex: 1; padding: 4px; font-size: 10px; border: 1px solid #fbcfe8; border-radius: 4px; cursor: pointer; background: #fdf2f8; color: #be185d; font-weight: 600;" title="开启画中画小窗，强行保持系统级最高渲染优先">
                            📺 画中画
                        </button>
                        <button id="btn-manual-next-lesson" style="flex: 1; padding: 4px; font-size: 10px; border: 1px solid #bae6fd; border-radius: 4px; cursor: pointer; background: #f0f9ff; color: #0284c7; font-weight: 600;">
                            ⏭ 下一节
                        </button>
                        <button id="btn-manual-next-course" style="flex: 1; padding: 4px; font-size: 10px; border: 1px solid #bae6fd; border-radius: 4px; cursor: pointer; background: #f0f9ff; color: #0284c7; font-weight: 600;">
                            ⏩ 下一课
                        </button>
                    </div>

                    <!-- 核心操作区：全课知识库导出 + 全视频批量下载 (支持未选课程与超大文件断点续传) -->
                    <div style="display: flex; flex-direction: column; gap: 5px; margin-bottom: 6px;">
                        <button id="btn-open-export" type="button" style="display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 6px; background: linear-gradient(135deg, #10b981, #059669); border: none; border-radius: 6px; color: #fff; font-size: 11px; font-weight: 700; cursor: pointer; box-shadow: 0 2px 6px rgba(16, 185, 129, 0.25);" title="一键导出所有课程(含未选课程)的大纲与AI题库全书">
                            📚 导出全课大纲题库 (含未选)
                        </button>
                        <button id="btn-open-video-download" type="button" style="display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 6px; background: linear-gradient(135deg, #0284c7, #2563eb); border: none; border-radius: 6px; color: #fff; font-size: 11px; font-weight: 700; cursor: pointer; box-shadow: 0 2px 6px rgba(2, 132, 199, 0.25);" title="支持直接下载或导出大文件断点续传离线下载包">
                            📥 批量下载全部视频 (含未选)
                        </button>
                    </div>

                    <!-- 状态指示底栏 -->
                    <div style="display: flex; justify-content: space-between; align-items: center; font-size: 9px; color: #10b981; padding-top: 4px; border-top: 1px solid #f1f5f9;">
                        <span>● 后台永不休眠保活</span>
                        <span>● 全量视频大纲离线下载</span>
                    </div>
                </div>
            </div>
        `;

        var style = document.createElement('style');
        style.textContent = `
            #enet-assistant-hud {
                position: fixed;
                top: 75px;
                right: 25px;
                z-index: 999999;
            }
            #hud-collapsed-view {
                width: 44px;
                height: 44px;
                background: #0284c7;
                color: #fff;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: 0 6px 18px rgba(2, 132, 199, 0.38);
                cursor: grab;
                transition: transform 0.15s, background 0.2s;
            }
            #hud-collapsed-view:hover {
                transform: scale(1.08);
                background: #0369a1;
            }
            #hud-collapsed-view:active {
                cursor: grabbing;
            }
            #hud-drag-handle:active {
                cursor: grabbing;
            }
        `;
        hud.appendChild(style);
        document.body.appendChild(hud);

        var collapsedView = document.getElementById('hud-collapsed-view');
        var expandedView = document.getElementById('hud-expanded-view');
        var btnCollapse = document.getElementById('btn-collapse');

        collapsedView.onclick = function () {
            collapsedView.style.display = 'none';
            expandedView.style.display = 'block';
            localStorage.setItem('enet_hud_collapsed', 'false');
        };

        btnCollapse.onclick = function () {
            expandedView.style.display = 'none';
            collapsedView.style.display = 'flex';
            localStorage.setItem('enet_hud_collapsed', 'true');
        };

        initHudDrag(hud);
        bindHudControls();
    }

    function initHudDrag(hud) {
        var positionKey = 'enet_hud_position';
        try {
            var saved = JSON.parse(localStorage.getItem(positionKey));
            if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
                hud.style.left = Math.min(Math.max(8, saved.x), window.innerWidth - 60) + 'px';
                hud.style.top = Math.min(Math.max(8, saved.y), window.innerHeight - 60) + 'px';
                hud.style.right = 'auto';
            }
        } catch (_) {}

        var dragTarget = document.getElementById('hud-drag-handle');
        var collapsedTarget = document.getElementById('hud-collapsed-view');

        [dragTarget, collapsedTarget].forEach(function (target) {
            if (!target) return;
            target.onpointerdown = function (e) {
                if (e.target.closest('button, input')) return;
                var startX = e.clientX;
                var startY = e.clientY;
                var rect = hud.getBoundingClientRect();
                var origLeft = rect.left;
                var origTop = rect.top;
                var moved = false;

                function onPointerMove(ev) {
                    var dx = ev.clientX - startX;
                    var dy = ev.clientY - startY;
                    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
                    var newLeft = Math.min(Math.max(8, origLeft + dx), window.innerWidth - hud.offsetWidth - 8);
                    var newTop = Math.min(Math.max(8, origTop + dy), window.innerHeight - hud.offsetHeight - 8);
                    hud.style.left = newLeft + 'px';
                    hud.style.top = newTop + 'px';
                    hud.style.right = 'auto';
                }

                function onPointerUp() {
                    window.removeEventListener('pointermove', onPointerMove);
                    window.removeEventListener('pointerup', onPointerUp);
                    if (moved) {
                        try {
                            localStorage.setItem(positionKey, JSON.stringify({
                                x: parseFloat(hud.style.left),
                                y: parseFloat(hud.style.top)
                            }));
                        } catch (_) {}
                    }
                }

                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
            };
        });
    }

    function bindHudControls() {
        var btnMaster = document.getElementById('btn-master-toggle');
        btnMaster.onclick = function () {
            config.enabled = !config.enabled;
            window._masterEnabled = config.enabled;
            localStorage.setItem('enet_master_enabled', String(config.enabled));
            btnMaster.innerText = config.enabled ? '接管中' : '已暂停';
            btnMaster.style.background = config.enabled ? '#0284c7' : '#94a3b8';
            showStatus(config.enabled ? '助手已开启接管' : '助手已暂停接管');
        };

        var btnPlayToggle = document.getElementById('btn-playback-toggle');
        btnPlayToggle.onclick = function () {
            var v = document.querySelector('video');
            if (!v) return;
            if (v.paused) {
                window._allowUserPause = false;
                v.play().catch(function () {});
                showStatus('用户主动恢复播放');
            } else {
                window._allowUserPause = true;
                v.pause();
                showStatus('用户主动暂停视频');
            }
        };

        var btnNext = document.getElementById('btn-toggle-next');
        btnNext.onclick = function () {
            config.autoNext = !config.autoNext;
            localStorage.setItem('enet_auto_next', String(config.autoNext));
            btnNext.innerText = '小节连播: ' + (config.autoNext ? '开' : '关');
            btnNext.style.background = config.autoNext ? '#e0f2fe' : '#f8fafc';
            btnNext.style.color = config.autoNext ? '#0369a1' : '#64748b';
        };

        var btnCross = document.getElementById('btn-toggle-cross');
        btnCross.onclick = function () {
            config.crossCourse = !config.crossCourse;
            localStorage.setItem('enet_cross_course', String(config.crossCourse));
            btnCross.innerText = '跨课连播: ' + (config.crossCourse ? '开' : '关');
            btnCross.style.background = config.crossCourse ? '#e0f2fe' : '#f8fafc';
            btnCross.style.color = config.crossCourse ? '#0369a1' : '#64748b';
        };

        var btnAutoJump = document.getElementById('btn-toggle-autojump');
        if (btnAutoJump) {
            btnAutoJump.onclick = function () {
                config.autoJumpPlay = !config.autoJumpPlay;
                localStorage.setItem('enet_auto_jump_play', String(config.autoJumpPlay));
                btnAutoJump.innerText = '开页直达: ' + (config.autoJumpPlay ? '开' : '关');
                btnAutoJump.style.background = config.autoJumpPlay ? '#e0f2fe' : '#f8fafc';
                btnAutoJump.style.color = config.autoJumpPlay ? '#0369a1' : '#64748b';
                showStatus(config.autoJumpPlay ? '已开启打开网页直达播放页' : '已关闭自动直达播放页');
            };
        }

        var btnAutoLogin = document.getElementById('btn-toggle-autologin');
        if (btnAutoLogin) {
            btnAutoLogin.onclick = function () {
                config.autoLogin = !config.autoLogin;
                localStorage.setItem('enet_auto_login', String(config.autoLogin));
                btnAutoLogin.innerText = '自动登录: ' + (config.autoLogin ? '开' : '关');
                btnAutoLogin.style.background = config.autoLogin ? '#dcfce7' : '#f8fafc';
                btnAutoLogin.style.color = config.autoLogin ? '#15803d' : '#64748b';
                showStatus(config.autoLogin ? '已开启基于网页缓存的自动登录' : '已关闭自动登录');
            };
        }

        var btnClearLogin = document.getElementById('btn-clear-login-cache');
        if (btnClearLogin) {
            btnClearLogin.onclick = function () {
                clearLoginCache();
            };
        }

        var btnMute = document.getElementById('btn-toggle-mute');
        btnMute.onclick = function () {
            config.autoMute = !config.autoMute;
            localStorage.setItem('enet_auto_mute', String(config.autoMute));
            btnMute.innerText = '静音: ' + (config.autoMute ? '开' : '关');
            btnMute.style.background = config.autoMute ? '#dcfce7' : '#fee2e2';
            btnMute.style.color = config.autoMute ? '#15803d' : '#b91c1c';

            var v = document.querySelector('video');
            if (v) {
                applyVideoMute(v);
            }
            showStatus(config.autoMute ? '已开启播放器静音' : '已关闭静音(恢复原声)');
        };

        var selectRefresh = document.getElementById('select-refresh-minutes');
        if (selectRefresh) {
            selectRefresh.onchange = function () {
                var val = parseInt(selectRefresh.value, 10) || 0;
                config.refreshMinutes = val;
                localStorage.setItem('enet_refresh_minutes', String(val));
                lastPeriodicRefreshTime = Date.now();
                showStatus(val > 0 ? ('已设置定时刷新: 每 ' + val + ' 分钟') : '已关闭定时刷新');
            };
        }

        var btnPip = document.getElementById('btn-toggle-pip');
        btnPip.onclick = async function () {
            var v = document.querySelector('video');
            if (!v) {
                showStatus('未找到视频元素');
                return;
            }
            try {
                if (document.pictureInPictureElement) {
                    await document.exitPictureInPicture();
                    showStatus('已退出画中画');
                } else {
                    await v.requestPictureInPicture();
                    showStatus('画中画已开启 · 切换应用可浮窗置顶');
                }
            } catch (err) {
                showStatus('画中画开启受阻: ' + err.message);
            }
        };

        var inputSpeed = document.getElementById('input-speed');
        function setSpeed(rate) {
            rate = parseFloat(rate);
            if (!rate || rate <= 0) return;
            config.speed = rate;
            window._targetSpeed = rate;
            localStorage.setItem('enet_custom_speed', String(rate));
            inputSpeed.value = rate;
            var v = document.querySelector('video');
            if (v) v.playbackRate = rate;
            showStatus('已设定播放倍速为 ' + rate + 'x');
        }

        inputSpeed.onchange = function () { setSpeed(inputSpeed.value); };
        document.querySelectorAll('.btn-preset-speed').forEach(function (btn) {
            btn.onclick = function () { setSpeed(btn.getAttribute('data-rate')); };
        });

        var btnManualNextLesson = document.getElementById('btn-manual-next-lesson');
        btnManualNextLesson.onclick = function () {
            var lessonButtons = Array.from(document.querySelectorAll('button[data-lesson-index]'));
            var curIdx = -1;
            for (var i = 0; i < lessonButtons.length; i++) {
                if (lessonButtons[i].className.includes('border-primary') || lessonButtons[i].className.includes('ring-primary') || lessonButtons[i].querySelector('.text-primary')) {
                    curIdx = i;
                    break;
                }
            }
            if (curIdx >= 0 && curIdx < lessonButtons.length - 1) {
                lessonButtons[curIdx + 1].click();
                showStatus('已手动切换至下一小节');
            } else {
                showStatus('当前已是本课最后一小节');
            }
        };

        var btnManualNextCourse = document.getElementById('btn-manual-next-course');
        btnManualNextCourse.onclick = function () {
            var topicId = getCurrentTopicId();
            var courseId = getCurrentCourseId();
            handleCrossCourseNext(topicId, courseId);
        };

        // 绑定一键导出知识库大纲按钮
        var btnOpenExport = document.getElementById('btn-open-export');
        if (btnOpenExport) {
            btnOpenExport.onclick = function () {
                var topicId = getCurrentTopicId();
                openExportModal(topicId);
            };
        }

        // 绑定全视频批量下载按钮
        var btnOpenVideo = document.getElementById('btn-open-video-download');
        if (btnOpenVideo) {
            btnOpenVideo.onclick = function () {
                var topicId = getCurrentTopicId();
                openVideoDownloadModal(topicId);
            };
        }
    }

    function showStatus(text) {
        var statusEl = document.getElementById('hud-status');
        if (statusEl) {
            statusEl.innerText = text;
            statusEl.title = text;
        }
    }
    window._enetShowStatus = showStatus;

    function updateUI(videoPercent, platformProgress, title, badgeText) {
        var nameEl = document.getElementById('hud-course-name');
        var badgeEl = document.getElementById('hud-pct-badge');
        var fillEl = document.getElementById('hud-progress-fill');

        if (nameEl && title) {
            nameEl.innerText = title;
            nameEl.title = title;
        }
        if (badgeEl) {
            badgeEl.innerText = badgeText || (Math.round(videoPercent) + '%');
        }
        if (fillEl) {
            fillEl.style.width = Math.min(100, Math.max(0, videoPercent)) + '%';
        }
    }

    // =========================================================================
    // 5. 核心方案一：官方沉淀的结构化大纲 + 核心问答题库导出引擎
    // =========================================================================
    function openExportModal(defaultTopicId) {
        if (document.getElementById('enet-export-modal')) return;

        var curCourseId = getCurrentCourseId();
        var topicId = defaultTopicId || getCurrentTopicId();

        var modal = document.createElement('div');
        modal.id = 'enet-export-modal';
        modal.style.cssText = 'position: fixed; inset: 0; background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(4px); z-index: 10000000; display: flex; align-items: center; justify-content: center; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b;';

        modal.innerHTML = `
            <div style="background: #ffffff; border-radius: 16px; width: min(480px, 92vw); padding: 22px; box-shadow: 0 20px 45px -10px rgba(0,0,0,0.3); border: 1px solid #e2e8f0; position: relative;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; border-b: 1px solid #f1f5f9; padding-bottom: 10px;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="font-size: 20px;">📚</span>
                        <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #0284c7;">全课程官方大纲与题库导出器</h3>
                    </div>
                    <button id="modal-close-btn" style="border: none; background: #f1f5f9; width: 28px; height: 28px; border-radius: 50%; font-size: 14px; cursor: pointer; color: #64748b;">✕</button>
                </div>

                <p style="margin: 0 0 14px; font-size: 12px; color: #64748b; line-height: 1.6;">
                    基于平台官方 AI 知识库，直接导出各课的<strong>【章节大纲与内容提要】</strong>、<strong>【核心问答题库(Q&A)】</strong>、<strong>【重要知识金句】</strong>与<strong>【全文逐字稿】</strong>。
                </p>

                <!-- 导出范围选择 -->
                <div style="margin-bottom: 12px; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                    <div style="font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px;">导出范围：</div>
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 12px; margin-bottom: 4px; cursor: pointer;">
                        <input type="radio" name="export-scope" value="topic" ${topicId ? 'checked' : 'disabled'}>
                        <span><strong>本专题全部课程</strong> ${topicId ? '(推荐，一键汇总全套专题)' : '(需在专题页面或加载到专题ID)'}</span>
                    </label>
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 12px; cursor: pointer;">
                        <input type="radio" name="export-scope" value="course" ${!topicId && curCourseId ? 'checked' : ''}>
                        <span>仅导出当前正在观看的单门课程</span>
                    </label>
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 11px; margin-top: 6px; padding-top: 6px; border-top: 1px dashed #cbd5e1; color: #0284c7; cursor: pointer;">
                        <input type="checkbox" id="chk-auto-enroll" checked>
                        <span><strong>自动一键解锁未选修课程</strong> (批量登记选课，确保大纲无遗漏)</span>
                    </label>
                </div>

                <!-- 导出内容选择 -->
                <div style="margin-bottom: 14px; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                    <div style="font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px;">包含内容：</div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 12px;">
                        <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                            <input type="checkbox" id="chk-chapters" checked>
                            <span>📌 结构化章节大纲 (带时间戳)</span>
                        </label>
                        <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                            <input type="checkbox" id="chk-questions" checked>
                            <span>❓ 官方核心问答库 (Q&A)</span>
                        </label>
                        <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                            <input type="checkbox" id="chk-keysentences" checked>
                            <span>💡 核心知识金句与关键词</span>
                        </label>
                        <label style="display: flex; align-items: flex-start; gap: 6px; cursor: pointer; grid-column: span 2;">
                            <input type="checkbox" id="chk-transcript" style="margin-top: 2px;">
                            <span>📝 课堂原声逐字稿全文 (字幕) <span style="color: #ea580c; font-size: 11px; font-weight: 600;">(⚠️开启后文本达数十万字，取消可缩减95%体积)</span></span>
                        </label>
                    </div>
                </div>

                <!-- 导出格式选择 -->
                <div style="margin-bottom: 14px; display: flex; align-items: center; gap: 14px; font-size: 12px; padding: 0 4px;">
                    <span style="font-weight: 700; color: #334155;">文件格式：</span>
                    <label style="display: flex; align-items: center; gap: 4px; cursor: pointer;">
                        <input type="radio" name="export-format" value="markdown" checked>
                        <span>Markdown 文档 (.md)</span>
                    </label>
                    <label style="display: flex; align-items: center; gap: 4px; cursor: pointer;">
                        <input type="radio" name="export-format" value="json">
                        <span>JSON 数据 (.json)</span>
                    </label>
                </div>

                <!-- 进度显示条 (默认隐藏) -->
                <div id="export-progress-container" style="display: none; margin-bottom: 14px;">
                    <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px;">
                        <span id="export-progress-text" style="color: #0284c7; font-weight: 600;">正在准备抓取…</span>
                        <span id="export-progress-pct" style="color: #64748b; font-weight: 700;">0%</span>
                    </div>
                    <div style="height: 6px; background: #e2e8f0; border-radius: 999px; overflow: hidden;">
                        <div id="export-progress-bar" style="width: 0%; height: 100%; background: linear-gradient(90deg, #0284c7, #10b981); transition: width 0.2s;"></div>
                    </div>
                </div>

                <!-- 底部操作按钮 -->
                <div style="display: flex; gap: 10px; justify-content: flex-end;">
                    <button id="modal-cancel-btn" style="padding: 8px 16px; border: 1px solid #cbd5e1; background: #fff; color: #475569; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer;">取消</button>
                    <button id="modal-start-btn" style="padding: 8px 20px; border: none; background: linear-gradient(135deg, #0284c7, #0369a1); color: #fff; border-radius: 8px; font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 12px rgba(2, 132, 199, 0.3);">🚀 开始抓取导出</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        var closeModal = function () {
            if (modal.parentNode) modal.parentNode.removeChild(modal);
        };

        document.getElementById('modal-close-btn').onclick = closeModal;
        document.getElementById('modal-cancel-btn').onclick = closeModal;

        document.getElementById('modal-start-btn').onclick = async function () {
            var scope = document.querySelector('input[name="export-scope"]:checked')?.value || 'topic';
            var format = document.querySelector('input[name="export-format"]:checked')?.value || 'markdown';
            var autoEnroll = document.getElementById('chk-auto-enroll') ? document.getElementById('chk-auto-enroll').checked : true;
            var includeChapters = document.getElementById('chk-chapters').checked;
            var includeQuestions = document.getElementById('chk-questions').checked;
            var includeKeySentences = document.getElementById('chk-keysentences').checked;
            var includeTranscript = document.getElementById('chk-transcript').checked;

            var progressContainer = document.getElementById('export-progress-container');
            var progressText = document.getElementById('export-progress-text');
            var progressPct = document.getElementById('export-progress-pct');
            var progressBar = document.getElementById('export-progress-bar');
            var startBtn = document.getElementById('modal-start-btn');

            progressContainer.style.display = 'block';
            startBtn.disabled = true;
            startBtn.style.opacity = '0.6';
            startBtn.innerText = '正在导出中…';

            try {
                await executeKnowledgeExport({
                    scope: scope,
                    format: format,
                    autoEnroll: autoEnroll,
                    topicId: topicId,
                    currentCourseId: curCourseId,
                    includeChapters: includeChapters,
                    includeQuestions: includeQuestions,
                    includeKeySentences: includeKeySentences,
                    includeTranscript: includeTranscript,
                    onProgress: function (text, percent) {
                        progressText.innerText = text;
                        progressPct.innerText = Math.round(percent) + '%';
                        progressBar.style.width = Math.min(100, Math.max(0, percent)) + '%';
                    }
                });

                progressText.innerText = '🎉 导出成功！正在唤起浏览器下载...';
                progressPct.innerText = '100%';
                progressBar.style.width = '100%';

                setTimeout(closeModal, 1800);
            } catch (err) {
                alert('导出遇到问题: ' + err.message);
                startBtn.disabled = false;
                startBtn.style.opacity = '1';
                startBtn.innerText = '重新尝试导出';
            }
        };
    }

    // =========================================================================
    // 6. 核心方案二：全课视频高清批量下载与断点续传离线包生成器 (含未选课程解锁)
    // =========================================================================
    function openVideoDownloadModal(defaultTopicId) {
        if (document.getElementById('enet-video-download-modal')) return;

        var curCourseId = getCurrentCourseId();
        var topicId = defaultTopicId || getCurrentTopicId();

        var modal = document.createElement('div');
        modal.id = 'enet-video-download-modal';
        modal.style.cssText = 'position: fixed; inset: 0; background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(4px); z-index: 10000000; display: flex; align-items: center; justify-content: center; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b;';

        modal.innerHTML = `
            <div style="background: #ffffff; border-radius: 16px; width: min(540px, 94vw); padding: 22px; box-shadow: 0 20px 45px -10px rgba(0,0,0,0.3); border: 1px solid #e2e8f0; position: relative; max-height: 90vh; overflow-y: auto;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="font-size: 22px;">🎬</span>
                        <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #0284c7;">全课程高清视频批量下载管理器</h3>
                    </div>
                    <button id="vmodal-close-btn" style="border: none; background: #f1f5f9; width: 28px; height: 28px; border-radius: 50%; font-size: 14px; cursor: pointer; color: #64748b;">✕</button>
                </div>

                <div style="margin: 0 0 12px; font-size: 12px; color: #64748b; line-height: 1.6; background: #f0fdf4; border: 1px solid #bbf7d0; padding: 10px 12px; border-radius: 8px;">
                    💡 <strong>超大视频文件保障方案说明</strong>：<br>
                    全套专题通常包含几十讲高清视频（<strong>总计 10GB~60GB+</strong>）。若直接使用浏览器常规下载，极易引发<strong>浏览器内存溢出崩溃(OOM)</strong>或<strong>频繁网络中断无法续传</strong>。<br>
                    建议优先使用<strong>【断点续传离线脚本包】</strong>：无需浏览器内存、支持断网断点续传，并自动按课程创建专属文件夹归档！
                </div>

                <!-- 下载范围选择 -->
                <div style="margin-bottom: 12px; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                    <div style="font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px;">下载范围：</div>
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 12px; margin-bottom: 4px; cursor: pointer;">
                        <input type="radio" name="video-scope" value="topic" ${topicId ? 'checked' : 'disabled'}>
                        <span><strong>本专题全量课程视频</strong> ${topicId ? '(推荐，全套一键下齐)' : '(需在专题页面或加载到专题ID)'}</span>
                    </label>
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 12px; margin-bottom: 4px; cursor: pointer;">
                        <input type="radio" name="video-scope" value="course" ${!topicId && curCourseId ? 'checked' : ''}>
                        <span>仅下载当前正在观看的单门课程 (全部小节)</span>
                    </label>
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 12px; cursor: pointer;">
                        <input type="radio" name="video-scope" value="current-lesson">
                        <span>仅下载当前小节单个视频 (最快速)</span>
                    </label>

                    <label style="display: flex; align-items: center; gap: 6px; font-size: 11px; margin-top: 8px; padding-top: 6px; border-top: 1px dashed #cbd5e1; color: #0284c7; cursor: pointer;">
                        <input type="checkbox" id="chk-video-auto-enroll" checked>
                        <span><strong>自动一键解锁专题未选课程</strong> (自动登记选修，确保所有未选课程视频均可下载)</span>
                    </label>
                </div>

                <!-- 下载方式选择 (应对大文件) -->
                <div style="margin-bottom: 14px; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                    <div style="font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px;">下载执行方式 (应对几十GB大文件)：</div>
                    <label style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; margin-bottom: 8px; cursor: pointer;">
                        <input type="radio" name="video-action-mode" value="script" checked style="margin-top: 3px;">
                        <div>
                            <strong style="color: #0284c7;">🚀 导出【Aria2 / Windows 离线断点续传脚本包】(强烈推荐)</strong>
                            <div style="color: #64748b; font-size: 11px; margin-top: 2px;">
                                生成一键运行的 <code>.bat</code> 批处理脚本与直链任务清单。自动按课程建立子文件夹分类，支持关机继续下载、多线程满速、0 浏览器内存占用，彻底杜绝浏览器崩溃！
                            </div>
                        </div>
                    </label>

                    <label style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; margin-bottom: 8px; cursor: pointer;">
                        <input type="radio" name="video-action-mode" value="copy-urls" style="margin-top: 3px;">
                        <div>
                            <strong style="color: #0f766e;">📋 复制【全量 MP4 直链清单】</strong>
                            <div style="color: #64748b; font-size: 11px; margin-top: 2px;">
                                解析出所有视频带有阿里 CDN 凭证的直接 MP4 下载链接，可直接批量复制粘贴到 <strong>IDM、迅雷、夸克网盘</strong> 离线下载。
                            </div>
                        </div>
                    </label>

                    <label style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; cursor: pointer;">
                        <input type="radio" name="video-action-mode" value="browser-queue" style="margin-top: 3px;">
                        <div>
                            <strong style="color: #b45309;">🌐 浏览器受控串行排队下载 (单任务依次下载)</strong>
                            <div style="color: #64748b; font-size: 11px; margin-top: 2px;">
                                无需安装任何额外软件。采用严格的单任务间隔排队下载防并发崩溃（适合视频较少或单小节下载）。
                            </div>
                        </div>
                    </label>
                </div>

                <!-- 进度显示条 -->
                <div id="vdownload-progress-container" style="display: none; margin-bottom: 14px;">
                    <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px;">
                        <span id="vdownload-progress-text" style="color: #0284c7; font-weight: 600;">正在准备解析…</span>
                        <span id="vdownload-progress-pct" style="color: #64748b; font-weight: 700;">0%</span>
                    </div>
                    <div style="height: 6px; background: #e2e8f0; border-radius: 999px; overflow: hidden;">
                        <div id="vdownload-progress-bar" style="width: 0%; height: 100%; background: linear-gradient(90deg, #0284c7, #10b981); transition: width 0.2s;"></div>
                    </div>
                </div>

                <!-- 结果输出容器 (用于复制直链等) -->
                <div id="vdownload-result-box" style="display: none; margin-bottom: 14px;"></div>

                <!-- 底部操作按钮 -->
                <div style="display: flex; gap: 10px; justify-content: flex-end;">
                    <button id="vmodal-cancel-btn" style="padding: 8px 16px; border: 1px solid #cbd5e1; background: #fff; color: #475569; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer;">取消</button>
                    <button id="vmodal-start-btn" style="padding: 8px 20px; border: none; background: linear-gradient(135deg, #0284c7, #0369a1); color: #fff; border-radius: 8px; font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 12px rgba(2, 132, 199, 0.3);">🚀 开始解析并下载</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        var closeModal = function () {
            if (modal.parentNode) modal.parentNode.removeChild(modal);
        };

        document.getElementById('vmodal-close-btn').onclick = closeModal;
        document.getElementById('vmodal-cancel-btn').onclick = closeModal;

        document.getElementById('vmodal-start-btn').onclick = async function () {
            var scope = document.querySelector('input[name="video-scope"]:checked')?.value || 'topic';
            var actionMode = document.querySelector('input[name="video-action-mode"]:checked')?.value || 'script';
            var autoEnroll = document.getElementById('chk-video-auto-enroll') ? document.getElementById('chk-video-auto-enroll').checked : true;

            var progressContainer = document.getElementById('vdownload-progress-container');
            var progressText = document.getElementById('vdownload-progress-text');
            var progressPct = document.getElementById('vdownload-progress-pct');
            var progressBar = document.getElementById('vdownload-progress-bar');
            var startBtn = document.getElementById('vmodal-start-btn');
            var resultBox = document.getElementById('vdownload-result-box');

            progressContainer.style.display = 'block';
            startBtn.disabled = true;
            startBtn.style.opacity = '0.6';
            startBtn.innerText = '正在批量解析中…';

            try {
                await executeVideoBatchDownload({
                    scope: scope,
                    actionMode: actionMode,
                    autoEnroll: autoEnroll,
                    topicId: topicId,
                    currentCourseId: curCourseId,
                    resultBox: resultBox,
                    onProgress: function (text, percent) {
                        progressText.innerText = text;
                        progressPct.innerText = Math.round(percent) + '%';
                        progressBar.style.width = Math.min(100, Math.max(0, percent)) + '%';
                    }
                });

                progressPct.innerText = '100%';
                progressBar.style.width = '100%';

                if (actionMode !== 'copy-urls') {
                    progressText.innerText = '🎉 解析完成！下载任务已顺利触发！';
                    setTimeout(closeModal, 2500);
                } else {
                    progressText.innerText = '🎉 直链解析完成，请在下方点击一键复制！';
                    startBtn.disabled = false;
                    startBtn.style.opacity = '1';
                    startBtn.innerText = '重新解析';
                }
            } catch (err) {
                alert('视频下载解析遇到问题: ' + err.message);
                startBtn.disabled = false;
                startBtn.style.opacity = '1';
                startBtn.innerText = '重新尝试下载';
            }
        };
    }

    // =========================================================================
    // 6.0 网络请求辅助层：自动注入鉴权 Token、Header 与多候选防 404 兜底
    // =========================================================================
    function getCapturedToken() {
        if (window._enetAuthToken) return window._enetAuthToken;
        try {
            var saved = localStorage.getItem('enet_auth_token');
            if (saved) return saved;

            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (!k) continue;
                var lk = k.toLowerCase();
                if (lk.includes('token') || lk.includes('auth') || lk.includes('user') || lk.includes('login')) {
                    var val = localStorage.getItem(k);
                    if (!val || typeof val !== 'string') continue;
                    if (val.startsWith('ey') || val.startsWith('Bearer ')) {
                        return val.replace(/^Bearer\s+/i, '').trim();
                    }
                    try {
                        var parsed = JSON.parse(val);
                        if (parsed && typeof parsed === 'object') {
                            var candidate = parsed.token || parsed.accessToken || parsed.access_token ||
                                parsed.data?.token || parsed.data?.accessToken ||
                                parsed.state?.token || parsed.state?.accessToken ||
                                parsed.value?.token;
                            if (candidate && typeof candidate === 'string') {
                                return candidate.replace(/^Bearer\s+/i, '').trim();
                            }
                        }
                    } catch (_) {}
                }
            }

            var cookieMatch = document.cookie.match(/(?:^|;\s*)(?:token|accessToken|Authorization)=([^;]+)/i);
            if (cookieMatch) {
                return decodeURIComponent(cookieMatch[1]).replace(/^Bearer\s+/i, '').trim();
            }
        } catch (_) {}
        return '';
    }

    async function safeFetchJson(urls, fetchOptions) {
        if (!Array.isArray(urls)) urls = [urls];
        fetchOptions = fetchOptions || {};
        var token = getCapturedToken();
        var headers = Object.assign({
            'Accept': 'application/json, text/plain, */*',
            'tenant-id': '1'
        }, fetchOptions.headers || {});

        if (token && !headers['Authorization'] && !headers['authorization']) {
            headers['Authorization'] = 'Bearer ' + token;
        }

        var opt = Object.assign({
            method: 'GET',
            credentials: 'same-origin'
        }, fetchOptions, { headers: headers });

        var lastError = null;
        for (var i = 0; i < urls.length; i++) {
            var u = urls[i];
            try {
                var res = await fetch(u, opt);
                if (!res.ok) {
                    lastError = new Error(`接口响应错误 HTTP ${res.status}: ${res.statusText}`);
                    continue;
                }
                var ctype = res.headers.get('content-type') || '';
                if (ctype.includes('text/html')) {
                    lastError = new Error(`接口 ${u} 返回了 HTML 页面而非 JSON`);
                    continue;
                }
                var text = await res.text();
                var trimmed = text ? text.trim() : '';
                if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
                    lastError = new Error(`接口 ${u} 返回内容非有效 JSON: ${trimmed.slice(0, 100)}`);
                    continue;
                }
                var json = JSON.parse(trimmed);
                return json;
            } catch (err) {
                lastError = err;
            }
        }
        throw lastError || new Error('所有候选接口均未返回有效 JSON 数据');
    }

    // 自动为本专题未选修课程批量选课解锁
    async function autoEnrollCourses(courseIds) {
        if (!Array.isArray(courseIds) || courseIds.length === 0) return false;
        var validIds = courseIds.map(String).filter(Boolean);
        if (validIds.length === 0) return false;

        var candidates = [
            '/admin-api/future-teacher/user-elective/batch-create',
            '/app-api/future-teacher/user-elective/batch-create',
            '/future-teacher/user-elective/batch-create'
        ];

        var token = getCapturedToken();
        var headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json, text/plain, */*',
            'tenant-id': '1'
        };
        if (token) headers['Authorization'] = 'Bearer ' + token;

        for (var i = 0; i < candidates.length; i++) {
            try {
                var res = await fetch(candidates[i], {
                    method: 'POST',
                    headers: headers,
                    credentials: 'same-origin',
                    body: JSON.stringify({ courseIds: validIds })
                });
                if (res.ok) {
                    console.log('[enetHelper] 自动批量选课解锁成功，已选入课程数:', validIds.length);
                    return true;
                }
            } catch (_) {}
        }
        return false;
    }

    // 解析阿里云 VOD 视频高清 MP4 直链
    async function fetchVideoDownloadUrl(mediaId, courseId) {
        if (!mediaId) return null;
        var queryParams = 'mediaId=' + encodeURIComponent(mediaId) + (courseId ? '&courseId=' + encodeURIComponent(courseId) : '');
        var candidates = [
            '/admin-api/media/admin/getMediaTranscodeInfo?' + queryParams,
            '/app-api/media/admin/getMediaTranscodeInfo?' + queryParams,
            '/media/admin/getMediaTranscodeInfo?' + queryParams,
            '/app-api/media/getMediaTranscodeInfo?' + queryParams,
            '/course/learning-detail/getTranscodeInfo?' + queryParams
        ];

        try {
            var json = await safeFetchJson(candidates);
            if (!json) return null;
            var data = json.data || json;
            if (typeof data === 'string' && data.startsWith('http')) return data;
            if (data.playUrl && typeof data.playUrl === 'string') return data.playUrl;
            if (data.url && typeof data.url === 'string') return data.url;

            var playList = data.playInfoList || data.PlayInfoList || data.mediaList || [];
            if (Array.isArray(playList) && playList.length > 0) {
                var mp4s = playList.filter(function (p) {
                    var fmt = (p.format || p.Format || '').toLowerCase();
                    var url = (p.playURL || p.PlayURL || p.url || '').toLowerCase();
                    return fmt === 'mp4' || url.includes('.mp4');
                });
                var candidatesList = mp4s.length > 0 ? mp4s : playList;
                var best = candidatesList.find(function (p) {
                    var def = (p.definition || p.Definition || '').toUpperCase();
                    return def === 'HD' || def === 'OD' || def === '2K' || def === '4K';
                }) || candidatesList[candidatesList.length - 1];
                return best.playURL || best.PlayURL || best.url || null;
            }
        } catch (e) {
            console.warn('[enetHelper] 换取视频直链失败:', mediaId, e);
        }
        return null;
    }

    // =========================================================================
    // 6.1 导出执行核心逻辑 (支持自动解锁未选课与大纲题库导出)
    // =========================================================================
    async function executeKnowledgeExport(options) {
        var {
            scope, format, autoEnroll, topicId, currentCourseId,
            includeChapters, includeQuestions, includeKeySentences, includeTranscript,
            onProgress
        } = options;

        onProgress('正在加载课程大纲列表…', 5);

        var topicTitle = '高校教师网络培训系列课程';
        var coursesToFetch = [];

        if (scope === 'topic' && topicId) {
            // 步骤 1: 优先从缓存获取（页面 DOM 解析或先前 fetch 捕获的全量课程）
            var cachedInfo = getTopicCourses(topicId);
            if (cachedInfo && Array.isArray(cachedInfo.courses) && cachedInfo.courses.length > 0) {
                topicTitle = cachedInfo.topicName || topicTitle;
                coursesToFetch = cachedInfo.courses.map(function (c) {
                    return {
                        id: String(c.id || c.courseId),
                        title: c.title || c.courseName || '课程',
                        hours: c.hours || c.studyHours || 0,
                        teacher: c.teacher || c.teacherName || '-'
                    };
                });
            }

            // 步骤 2: 若缓存中无，直接探测当前页面 DOM 中的课程卡片
            if (coursesToFetch.length === 0) {
                var domCourseLinks = Array.from(document.querySelectorAll('a[href*="/courses/watch"]'));
                if (domCourseLinks.length > 0) {
                    coursesToFetch = domCourseLinks.map(function (a) {
                        var href = a.getAttribute('href') || '';
                        var m = href.match(/courseId=([^&]+)/);
                        var cid = m ? decodeURIComponent(m[1]) : '';
                        var titleEl = a.querySelector('h4');
                        return {
                            id: cid,
                            title: titleEl ? titleEl.innerText.trim() : '课程',
                            hours: '-',
                            teacher: '-'
                        };
                    }).filter(function (c) { return Boolean(c.id); });
                }
            }

            // 步骤 3: 若依然无，发起智能多候选网络请求
            if (coursesToFetch.length === 0) {
                var cleanId = topicId.replace(/^future-teacher-topic-/, '');
                var candidates = [
                    '/app-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId),
                    '/app-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(topicId),
                    '/admin-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId),
                    '/admin-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(topicId),
                    '/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId)
                ];
                try {
                    var topicJson = await safeFetchJson(candidates);
                    if (topicJson && topicJson.data) {
                        topicTitle = topicJson.data.topicName || topicTitle;
                        if (Array.isArray(topicJson.data.courses)) {
                            coursesToFetch = topicJson.data.courses.map(function (c) {
                                return {
                                    id: String(c.courseId || c.id),
                                    title: c.courseName || c.title || '课程',
                                    hours: c.hours || c.studyHours || 0,
                                    teacher: function () {
                                        if (Array.isArray(c.teachers) && c.teachers.length) {
                                            return c.teachers.map(t => t.name || t.teacherName).filter(Boolean).join('、');
                                        }
                                        return c.teacherName || c.mainTeacherName || '-';
                                    }()
                                };
                            });
                        }
                    }
                } catch (e) {
                    console.warn('[enetHelper] 请求专题详情接口失败:', e);
                }
            }
        }

        // 如果只抓取当前课程或上面未获取到
        if (coursesToFetch.length === 0 && currentCourseId) {
            coursesToFetch = [{
                id: String(currentCourseId),
                title: document.querySelector('h1')?.innerText?.trim() || '课程 ' + currentCourseId,
                hours: '-',
                teacher: '-'
            }];
        }

        if (coursesToFetch.length === 0) {
            throw new Error('未能识别到课程列表，请在专题页面或播放页面重试！');
        }

        // 自动批量选修解锁未选课程
        if (autoEnroll && coursesToFetch.length > 0) {
            onProgress('正在自动办理选修解锁未选课程…', 8);
            var allEnrollIds = coursesToFetch.map(c => c.id).filter(Boolean);
            await autoEnrollCourses(allEnrollIds);
        }

        var fullResults = [];
        var totalSteps = coursesToFetch.length;

        for (var cIdx = 0; cIdx < coursesToFetch.length; cIdx++) {
            var curCourse = coursesToFetch[cIdx];
            var baseProgress = (cIdx / totalSteps) * 90;
            onProgress(`[${cIdx + 1}/${totalSteps}] 正在读取《${curCourse.title}》章节树…`, baseProgress);

            var treeCandidates = [
                '/admin-api/course/learning-detail/treeList?courseId=' + encodeURIComponent(curCourse.id) + '&type=1',
                '/app-api/course/learning-detail/treeList?courseId=' + encodeURIComponent(curCourse.id) + '&type=1',
                '/course/learning-detail/treeList?courseId=' + encodeURIComponent(curCourse.id) + '&type=1'
            ];

            var lessons = [];
            try {
                var treeJson = await safeFetchJson(treeCandidates);
                lessons = Array.isArray(treeJson.data) ? treeJson.data : (Array.isArray(treeJson) ? treeJson : []);
            } catch (err) {
                console.warn(`[enetHelper] 获取《${curCourse.title}》章节失败:`, err);
                if (String(curCourse.id) === String(currentCourseId)) {
                    var lessonBtns = Array.from(document.querySelectorAll('button[data-lesson-index]'));
                    if (lessonBtns.length > 0) {
                        lessons = lessonBtns.map(function (btn, idx) {
                            return {
                                id: btn.getAttribute('data-media-id') || '',
                                mediaId: btn.getAttribute('data-media-id') || '',
                                mediaName: btn.querySelector('h4')?.innerText || `第 ${idx + 1} 讲`
                            };
                        });
                    }
                }
            }

            var courseData = {
                courseId: curCourse.id,
                title: curCourse.title,
                hours: curCourse.hours,
                teacher: curCourse.teacher,
                lessons: []
            };

            for (var lIdx = 0; lIdx < lessons.length; lIdx++) {
                var lessonItem = lessons[lIdx];
                var mediaId = lessonItem.videoId || lessonItem.mediaId || lessonItem.id;
                var lessonTitle = lessonItem.mediaName || lessonItem.chapterName || lessonItem.fileName || `第 ${lIdx + 1} 讲`;

                var stepProgress = baseProgress + ((lIdx + 1) / (lessons.length || 1)) * (90 / totalSteps);
                onProgress(`[${cIdx + 1}/${totalSteps}] 读取《${curCourse.title}》- ${lessonTitle}…`, stepProgress);

                var aiData = null;
                if (mediaId) {
                    try {
                        var meetCandidates = [
                            '/admin-api/media/meet/get?mediaId=' + encodeURIComponent(mediaId),
                            '/app-api/media/meet/get?mediaId=' + encodeURIComponent(mediaId),
                            '/media/meet/get?mediaId=' + encodeURIComponent(mediaId)
                        ];
                        var meetJson = await safeFetchJson(meetCandidates);
                        if (meetJson && meetJson.data) {
                            aiData = parseAiMeetInfo(meetJson.data);
                        }
                    } catch (e) {
                        console.warn('[enetHelper] 获取小节知识库失败，已跳过此节:', mediaId, e);
                    }
                }

                courseData.lessons.push({
                    mediaId: mediaId,
                    title: lessonTitle,
                    chapterName: lessonItem.chapterName || '',
                    aiData: aiData || {
                        autoChapters: [],
                        questions: [],
                        keySentences: [],
                        keywords: [],
                        transcript: ''
                    }
                });

                // 防刷短延时 (100ms)
                await new Promise(r => setTimeout(r, 100));
            }

            fullResults.push(courseData);
        }

        onProgress('正在组装文档内容…', 95);

        if (format === 'json') {
            var jsonStr = JSON.stringify({
                topicTitle: topicTitle,
                exportedAt: new Date().toLocaleString(),
                courses: fullResults
            }, null, 2);
            downloadBlob(new Blob([jsonStr], { type: 'application/json' }), `《${topicTitle}》题库与大纲全书.json`);
        } else {
            var mdContent = generateMarkdownContent(topicTitle, fullResults, {
                includeChapters, includeQuestions, includeKeySentences, includeTranscript
            });
            downloadBlob(new Blob([mdContent], { type: 'text/markdown;charset=utf-8' }), `《${topicTitle}》全课程大纲与题库全书.md`);
        }
    }

    // =========================================================================
    // 5.2 解析平台的 AI 沉淀数据对象
    // =========================================================================
    function parseAiMeetInfo(raw) {
        if (!raw) return null;

        function safeParse(item) {
            if (!item) return null;
            if (typeof item === 'object') return item;
            try { return JSON.parse(item); } catch (_) { return null; }
        }

        var autoChapters = [];
        var chaptersObj = safeParse(raw.autoChapters);
        var chaptersList = chaptersObj?.AutoChapters || chaptersObj?.autoChapters || [];
        if (Array.isArray(chaptersList)) {
            autoChapters = chaptersList.map(function (c) {
                var s = Number(c.Start) / 1000 || 0;
                var timeStr = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
                return {
                    title: c.Headline || c.Title || c.title || '章节要点',
                    content: c.Summary || c.Content || c.content || '',
                    time: timeStr
                };
            }).filter(i => Boolean(i.content));
        }

        var questions = [];
        var sumObj = safeParse(raw.summarization);
        var sumInner = sumObj?.Summarization || sumObj?.summarization || sumObj;
        var qList = sumInner?.QuestionsAnsweringSummary || sumInner?.questionsAnsweringSummary || [];
        if (Array.isArray(qList)) {
            questions = qList.map(function (q) {
                return {
                    question: q.Question || q.question || '',
                    answer: q.Answer || q.answer || ''
                };
            }).filter(q => q.question && q.answer);
        }

        var keySentences = [];
        var keywords = [];
        var meetObj = safeParse(raw.meetingAssistance);
        var meetInner = meetObj?.MeetingAssistance || meetObj?.meetingAssistance || meetObj;

        var kList = meetInner?.KeySentences || meetInner?.keySentences || [];
        if (Array.isArray(kList)) {
            keySentences = kList.map(item => (typeof item === 'string' ? item : item.Text || item.Sentence || '')).filter(Boolean);
        }

        var kwList = meetInner?.Keywords || meetInner?.keywords || [];
        if (Array.isArray(kwList)) {
            keywords = kwList.map(item => (typeof item === 'string' ? item : item.Text || item.Keyword || '')).filter(Boolean);
        }

        var transcript = '';
        var transObj = safeParse(raw.transcription);
        var transInner = transObj?.Transcription || transObj?.transcription || transObj;
        var paragraphs = transInner?.Paragraphs || transInner?.paragraphs || [];
        if (Array.isArray(paragraphs)) {
            var pTexts = [];
            paragraphs.forEach(function (p) {
                var words = p.Words || p.words || [];
                var pStr = '';
                words.forEach(function (w) { pStr += (w.Text || w.text || ''); });
                if (pStr.trim()) pTexts.push(pStr.trim());
            });
            transcript = pTexts.join('\n\n');
        }

        return {
            autoChapters,
            questions,
            keySentences,
            keywords,
            transcript
        };
    }

    // =========================================================================
    // 5.3 组装优美规范的 Markdown 文档
    // =========================================================================
    function generateMarkdownContent(topicTitle, courses, opts) {
        var lines = [];

        lines.push(`# ${topicTitle} - 全课程结构化大纲与核心题库全书\n`);
        lines.push(`> 📅 **导出时间**：${new Date().toLocaleString()}  `);
        lines.push(`> 🎓 **包含课程**：共 ${courses.length} 门课程  `);
        lines.push(`> 🛠 **数据来源**：全国高校教师网络培训中心平台官方 AI 知识库 (由 enetHelper 自动聚合导出)\n`);
        lines.push(`---\n`);

        // 生成目录导航
        lines.push(`## 📑 课程总目录\n`);
        courses.forEach(function (c, cIdx) {
            lines.push(`${cIdx + 1}. [${c.title}](#course-${c.courseId}) (共 ${c.lessons.length} 讲)`);
            c.lessons.forEach(function (l, lIdx) {
                lines.push(`   - [${lIdx + 1}. ${l.title}](#lesson-${l.mediaId || `${cIdx}-${lIdx}`})`);
            });
        });
        lines.push(`\n---\n`);

        // 详细内容
        courses.forEach(function (c, cIdx) {
            lines.push(`\n## <span id="course-${c.courseId}">第 ${cIdx + 1} 门：${c.title}</span>\n`);
            lines.push(`- **主讲教师**：${c.teacher || '-'}`);
            lines.push(`- **总课时量**：${c.hours || '-'} 学时`);
            lines.push(`- **小节数量**：共 ${c.lessons.length} 讲\n`);

            c.lessons.forEach(function (l, lIdx) {
                var anchor = `lesson-${l.mediaId || `${cIdx}-${lIdx}`}`;
                lines.push(`### <span id="${anchor}">${cIdx + 1}.${lIdx + 1} ${l.title}</span>\n`);

                var ai = l.aiData;
                var hasContent = false;

                // 1. 结构化大纲
                if (opts.includeChapters && ai.autoChapters && ai.autoChapters.length > 0) {
                    hasContent = true;
                    lines.push(`#### 📌 章节大纲与要点速览`);
                    ai.autoChapters.forEach(function (ch) {
                        lines.push(`- **[${ch.time}] ${ch.title}**`);
                        lines.push(`  > ${ch.content}`);
                    });
                    lines.push('');
                }

                // 2. 官方核心问答题库
                if (opts.includeQuestions && ai.questions && ai.questions.length > 0) {
                    hasContent = true;
                    lines.push(`#### ❓ 核心问答题库 (重点考核考点)`);
                    ai.questions.forEach(function (q, qIdx) {
                        lines.push(`**Q${qIdx + 1}：${q.question}**`);
                        lines.push(`> **【参考解答】**：${q.answer}\n`);
                    });
                }

                // 3. 核心金句
                if (opts.includeKeySentences && ai.keySentences && ai.keySentences.length > 0) {
                    hasContent = true;
                    lines.push(`#### 💡 核心知识金句与提炼`);
                    ai.keySentences.forEach(function (sen, sIdx) {
                        lines.push(`${sIdx + 1}. ${sen}`);
                    });
                    lines.push('');
                }

                // 4. 关键词
                if (opts.includeKeySentences && ai.keywords && ai.keywords.length > 0) {
                    hasContent = true;
                    lines.push(`#### 🏷️ 课程核心关键词`);
                    lines.push(ai.keywords.map(k => `\`# ${k}\``).join('  '));
                    lines.push('\n');
                }

                // 5. 课堂全文逐字稿
                if (opts.includeTranscript && ai.transcript) {
                    hasContent = true;
                    lines.push(`#### 📝 课堂原声逐字稿全文 (字幕)`);
                    lines.push('<details><summary>点击展开本节完整讲授逐字稿</summary>\n');
                    lines.push(ai.transcript);
                    lines.push('\n</details>\n');
                }

                if (!hasContent) {
                    lines.push(`*（本节暂无官方 AI 沉淀文本）*\n`);
                }

                lines.push(`---\n`);
            });
        });

        return lines.join('\n');
    }

    function downloadBlob(blob, filename) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1000);
    }

    // =========================================================================
    // 6.2 视频批量下载执行核心 (针对几十GB超大视频提供断点续传离线脚本包与排队下载)
    // =========================================================================
    function sanitizeFileName(name) {
        if (!name) return '未命名';
        return String(name).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
    }

    async function executeVideoBatchDownload(options) {
        var {
            scope, actionMode, autoEnroll, topicId, currentCourseId, resultBox, onProgress
        } = options;

        onProgress('正在加载课程清单…', 5);

        var topicTitle = '高校教师网络培训系列课程';
        var coursesToFetch = [];

        // 1. 获取目标课程列表
        if (scope === 'topic' && topicId) {
            var cachedInfo = getTopicCourses(topicId);
            if (cachedInfo && Array.isArray(cachedInfo.courses) && cachedInfo.courses.length > 0) {
                topicTitle = cachedInfo.topicName || topicTitle;
                coursesToFetch = cachedInfo.courses.map(function (c) {
                    return {
                        id: String(c.id || c.courseId),
                        title: c.title || c.courseName || '课程'
                    };
                });
            }

            if (coursesToFetch.length === 0) {
                var cleanId = topicId.replace(/^future-teacher-topic-/, '');
                var candidates = [
                    '/app-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId),
                    '/app-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(topicId),
                    '/admin-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(cleanId),
                    '/admin-api/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(topicId)
                ];
                try {
                    var topicJson = await safeFetchJson(candidates);
                    if (topicJson && topicJson.data) {
                        topicTitle = topicJson.data.topicName || topicTitle;
                        if (Array.isArray(topicJson.data.courses)) {
                            coursesToFetch = topicJson.data.courses.map(function (c) {
                                return {
                                    id: String(c.courseId || c.id),
                                    title: c.courseName || c.title || '课程'
                                };
                            });
                        }
                    }
                } catch (e) {
                    console.warn('[enetHelper] 获取专题详情课程失败:', e);
                }
            }
        }

        // 如果选择单门课或当前小节
        if (coursesToFetch.length === 0 || scope === 'course' || scope === 'current-lesson') {
            if (currentCourseId) {
                coursesToFetch = [{
                    id: String(currentCourseId),
                    title: document.querySelector('h1')?.innerText?.trim() || '课程 ' + currentCourseId
                }];
            }
        }

        if (coursesToFetch.length === 0) {
            throw new Error('未能识别到课程列表，请在专题或播放页面重试！');
        }

        // 2. 自动选课解锁未选修课程
        if (autoEnroll && coursesToFetch.length > 0) {
            onProgress('正在自动办理选修解锁未选课程…', 8);
            var allEnrollIds = coursesToFetch.map(c => c.id).filter(Boolean);
            await autoEnrollCourses(allEnrollIds);
        }

        // 3. 逐课解析课时树与视频直链
        var courseListWithVideos = [];
        var totalCourses = coursesToFetch.length;
        var flatAllVideos = [];

        for (var cIdx = 0; cIdx < coursesToFetch.length; cIdx++) {
            var curCourse = coursesToFetch[cIdx];
            var basePct = 10 + (cIdx / totalCourses) * 75;
            onProgress(`[${cIdx + 1}/${totalCourses}] 正在获取《${curCourse.title}》章节树…`, basePct);

            var treeCandidates = [
                '/admin-api/course/learning-detail/treeList?courseId=' + encodeURIComponent(curCourse.id) + '&type=1',
                '/app-api/course/learning-detail/treeList?courseId=' + encodeURIComponent(curCourse.id) + '&type=1',
                '/course/learning-detail/treeList?courseId=' + encodeURIComponent(curCourse.id) + '&type=1'
            ];

            var lessons = [];
            try {
                var treeJson = await safeFetchJson(treeCandidates);
                lessons = Array.isArray(treeJson.data) ? treeJson.data : (Array.isArray(treeJson) ? treeJson : []);
            } catch (err) {
                console.warn(`[enetHelper] 获取《${curCourse.title}》章节树失败:`, err);
            }

            // 如果是 current-lesson 模式，过滤只留下当前正在播放的小节
            if (scope === 'current-lesson') {
                var curVideoMediaId = document.querySelector('button.border-primary[data-media-id]')?.getAttribute('data-media-id') ||
                                      document.querySelector('button[data-lesson-index].ring-primary')?.getAttribute('data-media-id');
                if (curVideoMediaId) {
                    lessons = lessons.filter(l => (l.videoId || l.mediaId || l.id) === curVideoMediaId);
                } else if (lessons.length > 0) {
                    lessons = [lessons[0]];
                }
            }

            var courseRecord = {
                courseId: curCourse.id,
                title: curCourse.title,
                cleanTitle: sanitizeFileName(curCourse.title),
                videos: []
            };

            for (var lIdx = 0; lIdx < lessons.length; lIdx++) {
                var l = lessons[lIdx];
                var mediaId = l.videoId || l.mediaId || l.id;
                var lessonTitle = l.mediaName || l.chapterName || l.fileName || `第 ${lIdx + 1} 讲`;
                var cleanLessonTitle = String(lIdx + 1).padStart(2, '0') + '_' + sanitizeFileName(lessonTitle);

                var curPct = basePct + ((lIdx + 1) / (lessons.length || 1)) * (75 / totalCourses);
                onProgress(`[${cIdx + 1}/${totalCourses}] 解析《${curCourse.title}》第 ${lIdx + 1} 讲直链…`, curPct);

                var playUrl = null;
                if (mediaId) {
                    playUrl = await fetchVideoDownloadUrl(mediaId, curCourse.id);
                }

                if (playUrl) {
                    var vItem = {
                        courseId: curCourse.id,
                        courseTitle: curCourse.title,
                        cleanCourseTitle: courseRecord.cleanTitle,
                        lessonTitle: lessonTitle,
                        cleanFileName: cleanLessonTitle + '.mp4',
                        mediaId: mediaId,
                        url: playUrl
                    };
                    courseRecord.videos.push(vItem);
                    flatAllVideos.push(vItem);
                }

                await new Promise(r => setTimeout(r, 80));
            }

            if (courseRecord.videos.length > 0) {
                courseListWithVideos.push(courseRecord);
            }
        }

        if (flatAllVideos.length === 0) {
            throw new Error('未能解析到任何有效视频下载地址，可能该课程视频尚未转码或权限受限！');
        }

        onProgress(`解析完成！共获取到 ${flatAllVideos.length} 个视频直链，正在生成交付物…`, 92);

        // 4. 根据模式执行交付
        if (actionMode === 'script') {
            // 模式一：生成 Windows 断点续传批处理脚本 (.bat) + Aria2 任务文件 + 纯直链清单
            var pkg = generateBatchDownloadPackage(topicTitle, courseListWithVideos, flatAllVideos);

            // 触发下载 download_all_videos.bat
            downloadBlob(new Blob([pkg.batContent], { type: 'application/x-bat;charset=utf-8' }), `【一键极速断点续传下载】《${sanitizeFileName(topicTitle)}》.bat`);

            // 同时触发下载 aria2_tasks.txt
            setTimeout(function () {
                downloadBlob(new Blob([pkg.aria2Content], { type: 'text/plain;charset=utf-8' }), `aria2_tasks.txt`);
            }, 600);

            // 同时触发下载 urls_list.txt
            setTimeout(function () {
                downloadBlob(new Blob([pkg.urlsListContent], { type: 'text/plain;charset=utf-8' }), `urls_list.txt`);
            }, 1200);

            if (resultBox) {
                resultBox.style.display = 'block';
                resultBox.innerHTML = `
                    <div style="background: #f0fdf4; border: 1px solid #86efac; padding: 12px; border-radius: 8px; font-size: 12px; line-height: 1.6; color: #166534;">
                        ✅ <strong>批处理下载脚本已生成并触发下载！</strong><br>
                        1. 请将下载的 <code>【一键极速断点续传下载】.bat</code> 与 <code>aria2_tasks.txt</code> 移动到您想保存视频的硬盘目录。<br>
                        2. <strong>双击运行 <code>.bat</code> 脚本</strong>，即可全自动按课程创建文件夹分类、多线程满速下载！<br>
                        3. 即使电脑断网或关机，重新双击脚本即可继续断点续传，零内存压力！
                    </div>
                `;
            }

        } else if (actionMode === 'copy-urls') {
            // 模式二：展示直链并提供一键复制与 txt 下载
            var urlsText = flatAllVideos.map(v => v.url).join('\n');
            var detailedText = flatAllVideos.map(v => `[${v.courseTitle}] ${v.cleanFileName}\n${v.url}`).join('\n\n');

            if (resultBox) {
                resultBox.style.display = 'block';
                resultBox.innerHTML = `
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                            <span style="font-size: 12px; font-weight: 700; color: #334155;">共 ${flatAllVideos.length} 个视频 MP4 直链：</span>
                            <div style="display: flex; gap: 6px;">
                                <button id="btn-copy-pure-urls" style="padding: 4px 10px; font-size: 11px; background: #0284c7; color: #fff; border: none; border-radius: 4px; cursor: pointer;">📋 仅复制直链</button>
                                <button id="btn-download-txt-urls" style="padding: 4px 10px; font-size: 11px; background: #0f766e; color: #fff; border: none; border-radius: 4px; cursor: pointer;">💾 保存为 txt</button>
                            </div>
                        </div>
                        <textarea readonly style="width: 100%; height: 130px; font-size: 11px; font-family: Consolas, monospace; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; box-sizing: border-box; resize: vertical;">${detailedText}</textarea>
                    </div>
                `;

                document.getElementById('btn-copy-pure-urls').onclick = function () {
                    navigator.clipboard.writeText(urlsText).then(() => {
                        alert(`已成功复制 ${flatAllVideos.length} 条直链到剪贴板！可直接粘贴进 IDM/迅雷/夸克网盘进行批量下载。`);
                    }).catch(() => {
                        alert('复制受阻，请直接在上方输入框内全选复制！');
                    });
                };

                document.getElementById('btn-download-txt-urls').onclick = function () {
                    downloadBlob(new Blob([detailedText], { type: 'text/plain;charset=utf-8' }), `《${sanitizeFileName(topicTitle)}》视频直链清单.txt`);
                };
            }

        } else if (actionMode === 'browser-queue') {
            // 模式三：浏览器受控排队下载 (单任务串行队列，防止并发引发崩溃)
            onProgress(`已开启浏览器串行排队下载 (共 ${flatAllVideos.length} 讲)...`, 95);
            for (var i = 0; i < flatAllVideos.length; i++) {
                var v = flatAllVideos[i];
                onProgress(`正在通过浏览器下载 [${i + 1}/${flatAllVideos.length}]: 《${v.cleanFileName}》…`, 95 + ((i + 1) / flatAllVideos.length) * 5);
                var anchor = document.createElement('a');
                anchor.href = v.url;
                anchor.download = `[${v.cleanCourseTitle}]_${v.cleanFileName}`;
                anchor.target = '_blank';
                document.body.appendChild(anchor);
                anchor.click();
                setTimeout((function (el) { return function () { if (el.parentNode) el.parentNode.removeChild(el); }; })(anchor), 1000);
                // 间隔 1.5 秒发起下一个，避免浏览器崩溃与并发截断
                await new Promise(r => setTimeout(r, 1500));
            }
        }
    }

    // =========================================================================
    // 6.3 离线断点续传脚本与任务包组装 (Windows Bat + Aria2 + Curl)
    // =========================================================================
    function generateBatchDownloadPackage(topicTitle, courseListWithVideos, flatAllVideos) {
        var cleanTopic = sanitizeFileName(topicTitle);

        // 1. Aria2 任务列表
        var aria2Lines = [];
        flatAllVideos.forEach(function (v) {
            aria2Lines.push(v.url);
            aria2Lines.push(`  dir=${v.cleanCourseTitle}`);
            aria2Lines.push(`  out=${v.cleanFileName}`);
        });

        // 2. 纯直链列表
        var pureUrls = flatAllVideos.map(v => v.url).join('\r\n');

        // 3. 自包含双核智能 Windows .bat 脚本
        var batLines = [];
        batLines.push('@echo off');
        batLines.push('chcp 65001 >nul');
        batLines.push(`title 《${cleanTopic}》全部高清视频离线极速下载器`);
        batLines.push('echo ======================================================================');
        batLines.push('echo   全国高校网培/AIGC赋能高教 - 视频批量离线断点续传下载器');
        batLines.push(`echo   专题名称: 《${cleanTopic}》`);
        batLines.push(`echo   包含课程: 共 ${courseListWithVideos.length} 门课程，${flatAllVideos.length} 个视频`);
        batLines.push('echo ======================================================================');
        batLines.push('echo.');
        batLines.push('echo [说明] 本脚本完全在本地运行，零占用浏览器内存，彻底避免大文件卡顿崩溃！');
        batLines.push('echo [说明] 脚本支持断网与断点续传，若下载中断，重新双击本脚本即可继续下载！');
        batLines.push('echo.');
        batLines.push('echo 正在检测下载环境...');
        batLines.push('where aria2c >nul 2>nul');
        batLines.push('if %errorlevel% equ 0 (');
        batLines.push('    echo [检测成功] 已检测到本机已安装 aria2c，正在启用多线程极速下载引擎...');
        batLines.push('    if exist "aria2_tasks.txt" (');
        batLines.push('        aria2c -c -s 8 -x 8 -k 1M -j 3 -i "aria2_tasks.txt"');
        batLines.push('        goto finish');
        batLines.push('    )');
        batLines.push(')');
        batLines.push('echo [自动切换] 未检测到 aria2c，已自动切换为 Windows 内置 curl 断点续传引擎...');
        batLines.push('echo.');

        // 逐个课程创建文件夹与调用 curl 下载
        courseListWithVideos.forEach(function (c) {
            batLines.push(`echo ----------------------------------------------------------------------`);
            batLines.push(`echo 正在同步课程: 《${c.cleanTitle}》...`);
            batLines.push(`if not exist "${c.cleanTitle}" mkdir "${c.cleanTitle}"`);
            c.videos.forEach(function (v) {
                var targetPath = `${c.cleanTitle}\\${v.cleanFileName}`;
                batLines.push(`if exist "${targetPath}" (`);
                batLines.push(`    echo [已存在跳过] ${targetPath}`);
                batLines.push(`) else (`);
                batLines.push(`    echo [正在下载] ${targetPath} ...`);
                batLines.push(`    curl -C - -L --retry 3 --ssl-no-revoke "${v.url}" -o "${targetPath}"`);
                batLines.push(`)`);
            });
            batLines.push('echo.');
        });

        batLines.push(':finish');
        batLines.push('echo.');
        batLines.push('echo ======================================================================');
        batLines.push('echo   🎉 恭喜！《' + cleanTopic + '》全部视频已全部下载并整理完毕！');
        batLines.push('echo ======================================================================');
        batLines.push('pause');

        return {
            batContent: batLines.join('\r\n'),
            aria2Content: aria2Lines.join('\r\n'),
            urlsListContent: pureUrls
        };
    }

})();
