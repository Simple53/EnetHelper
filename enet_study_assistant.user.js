// ==UserScript==
// @name         全国高校网培/AIGC赋能高教 - 学习播放助手(V1.1)
// @namespace    https://github.com/Simple53/enetHelper
// @version      1.1.0
// @description  专为全国高校教师网络培训中心平台(aigc.enetedu.com)打造的高效播放助手：彻底解除切屏/失焦暂停、WebAudio软静音防Chromium挂起、独立Worker时钟防后台降频、多标签页防冲突、画中画支持、小节自动连播、跨课程全自动连播与优雅可拖拽悬浮控制面板
// @author       Simple53
// @match        *://aigc.enetedu.com/*
// @match        *://*.enetedu.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    console.log("[enetHelper V1.1] 全国高校教师网培学习播放助手已启动(强化后台持久播放版)...");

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
        // 核心突破 1：全局拔除切屏/失焦/离开页面监听器的注册权限
        // =============================================================
        var origAddEventListener = EventTarget.prototype.addEventListener;
        var BLOCKED_DOC_WIN_EVENTS = {
            'visibilitychange': true,
            'webkitvisibilitychange': true,
            'blur': true,
            'focusout': true,
            'focusin': true,
            'pagehide': true,
            'pageshow': true,
            'freeze': true,
            'resume': true
        };

        EventTarget.prototype.addEventListener = function (type, listener, options) {
            if (BLOCKED_DOC_WIN_EVENTS[type] && (this === window || this === document || this === document.documentElement || this === document.body)) {
                // 拦截平台试图监听切屏/失焦的代码
                return;
            }
            if (type === 'storage' && this === window) {
                // 拦截跨标签页 storage 同步暂停
                return;
            }
            return origAddEventListener.apply(this, arguments);
        };

        // =============================================================
        // 核心突破 2：捕获阶段事件阻断 (双保险，防止提前挂载的监听器)
        // =============================================================
        ['visibilitychange', 'webkitvisibilitychange'].forEach(function (evt) {
            origAddEventListener.call(document, evt, function (e) {
                e.stopImmediatePropagation();
                e.preventDefault();
                e.stopPropagation();
            }, true);
            origAddEventListener.call(window, evt, function (e) {
                e.stopImmediatePropagation();
                e.preventDefault();
                e.stopPropagation();
            }, true);
        });
        ['blur', 'focusout', 'pagehide'].forEach(function (evt) {
            origAddEventListener.call(window, evt, function (e) {
                e.stopImmediatePropagation();
                e.stopPropagation();
            }, true);
            origAddEventListener.call(document, evt, function (e) {
                e.stopImmediatePropagation();
                e.stopPropagation();
            }, true);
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
        // 核心突破 4：Web Audio GainNode 软静音 + Chromium媒体防休眠 (重大升级)
        // 关键技术：Chromium内核判定当窗口被切走且媒体muted=true时，会强行挂起视频解码！
        // 解决方案：保持video.muted=false，使用AudioContext GainNode在音频图层将音量衰减为0，
        // 既实现真实完全静音，又让Chromium判定标签页拥有活动音频输出，永不休眠挂起！
        // =============================================================
        window._enetAudioCtx = null;
        window._enetGainNode = null;
        window._enetSourceNode = null;

        function setupWebAudioForVideo(video) {
            if (!video || video._enetAudioBound) return;
            try {
                var AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;

                if (!window._enetAudioCtx) {
                    window._enetAudioCtx = new AudioCtx();
                }

                var ctx = window._enetAudioCtx;
                if (ctx.state === 'suspended') {
                    ctx.resume().catch(function () {});
                }

                // 创建媒体源与增益节点
                var source = ctx.createMediaElementSource(video);
                var gain = ctx.createGain();

                var autoMute = localStorage.getItem('enet_auto_mute') !== 'false';
                gain.gain.value = autoMute ? 0.0 : 1.0;

                source.connect(gain);
                gain.connect(ctx.destination);

                window._enetGainNode = gain;
                window._enetSourceNode = source;
                video._enetAudioBound = true;

                // 确保视频原生保持 unmuted，以便浏览器给予后台最高播放优先级
                video.muted = false;
                video.volume = 1.0;

                console.log("[enetHelper] Web Audio 软静音防挂起管线已挂载成功 (gain: " + gain.gain.value + ")");
            } catch (err) {
                console.warn("[enetHelper] Web Audio 管线挂载备用处理:", err.message);
                // 备用兜底：若跨域受阻，采用极微音量
                if (localStorage.getItem('enet_auto_mute') !== 'false') {
                    video.muted = false;
                    video.volume = 0.0001;
                }
            }
        }

        // 持续微音频信号保活 (即使无视频也阻止标签页被冻结)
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
                gain.gain.value = 0.000001; // 极限微弱无感
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                console.log("[enetHelper] 独立背景防休眠微振荡器已启动");
            } catch (_) {}
        }

        ['click', 'keydown', 'scroll', 'pointerdown'].forEach(function (evt) {
            window.addEventListener(evt, function () {
                initConstantWakeOscillator();
                if (window._enetAudioCtx && window._enetAudioCtx.state === 'suspended') {
                    window._enetAudioCtx.resume().catch(function () {});
                }
                requestScreenWakeLock();
            }, { passive: true });
        });

        // 屏幕常亮 WakeLock API (防电脑休眠锁屏)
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
        // 平台使用 BroadcastChannel("video-playback") 互踢互暂停
        // =============================================================
        if (window.BroadcastChannel) {
            var OrigBC = window.BroadcastChannel;
            window.BroadcastChannel = function (name) {
                if (name === 'video-playback') {
                    // 为当前标签页分配私有通道，隔离互斥暂停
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
            // 允许用户手动在面板或视频控件上点击暂停、允许快进seeking中
            if (!window._masterEnabled || window._allowUserPause || window._isSeeking) {
                return origPause.apply(this, arguments);
            }
            // 只要视频未自然结束，绝不允许任何外部脚本或失去焦点触发 pause
            if (!this.ended) {
                console.log("[enetHelper] 拦截后台/切屏引起的 pause 调用，强制保持播放状态");
                return;
            }
            return origPause.apply(this, arguments);
        };

        // =============================================================
        // 核心突破 7：劫持 playbackRate Setter 与倍速解锁
        // =============================================================
        var origDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
        if (origDesc) {
            Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
                get: function () { return origDesc.get.call(this); },
                set: function (val) {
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
        // 解锁拖动进度限制 (watchEndTime) + 自动播放 + 实例捕获
        // =============================================================
        var _aliplayer = window.Aliplayer;
        function wrapAliplayer(PlayerClass) {
            if (!PlayerClass || PlayerClass._enetWrapped) return PlayerClass;
            var Wrapped = function (options, callback) {
                console.log("[enetHelper] 检测到 Aliplayer 实例创建，注入增强参数...");
                if (options && typeof options === 'object') {
                    // 解锁快进/拖动时间限制
                    options.watchEndTime = 999999;
                    options.autoplay = true;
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
                    } catch (_) {}
                    if (callback) callback(player);
                });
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
        // 核心突破 9：拦截 fetch 响应捕获专题与课程数据
        // =============================================================
        var origFetch = window.fetch;
        if (origFetch) {
            window.fetch = async function () {
                var response = await origFetch.apply(this, arguments);
                try {
                    var url = typeof arguments[0] === 'string' ? arguments[0] : (arguments[0] && arguments[0].url) || '';
                    if (url.includes('topic-detail')) {
                        var clone = response.clone();
                        clone.json().then(function (data) {
                            if (data && data.data && data.data.courses) {
                                console.log("[enetHelper] 自动捕获到专题课程全量数据，共 " + data.data.courses.length + " 门课程");
                                var tid = data.data.topicId || (url.match(/topicId=(\d+)/)?.[1]);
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
                } catch (_) {}
                return response;
            };
        }

        // =============================================================
        // 核心突破 10：独立 Web Worker 高频后台时钟 (彻底免疫浏览器休眠/降频)
        // Chromium 对后台标签页的 setInterval 降频至 1分钟/次，Web Worker 绝不降频！
        // =============================================================
        var lastVideoTime = 0;
        var lastAdvanceAt = Date.now();

        function runBackgroundWatchdogTick() {
            var v = document.querySelector('video');
            if (!v) return;

            if (!v._enetBound) {
                v._enetBound = true;
                origAddEventListener.call(v, 'seeking', function () { window._isSeeking = true; });
                origAddEventListener.call(v, 'seeked', function () {
                    setTimeout(function () { window._isSeeking = false; }, 350);
                });
                origAddEventListener.call(v, 'pause', function () {
                    if (window._masterEnabled && !window._allowUserPause && !window._isSeeking && !v.ended) {
                        Promise.resolve().then(function () {
                            window._studyAssistantPlay && window._studyAssistantPlay(v);
                        });
                    }
                });
                ['loadedmetadata', 'canplay'].forEach(function (type) {
                    origAddEventListener.call(v, type, function () {
                        setupWebAudioForVideo(v);
                        window._studyAssistantPlay && window._studyAssistantPlay(v);
                    });
                });
            }

            // 挂载 Web Audio 软静音
            setupWebAudioForVideo(v);

            if (!window._masterEnabled) return;

            // 保持倍速设置
            var targetSpeed = parseFloat(localStorage.getItem('enet_custom_speed') || '1.0');
            if (targetSpeed && Math.abs(v.playbackRate - targetSpeed) > 0.05) {
                if (origDesc && origDesc.set) origDesc.set.call(v, targetSpeed);
                else v.playbackRate = targetSpeed;
            }

            // 避免后台假死：如果在播放状态但进度长时间完全不动 (12秒卡死踢活)
            if (Math.abs(v.currentTime - lastVideoTime) > 0.25) {
                lastVideoTime = v.currentTime;
                lastAdvanceAt = Date.now();
            } else if (!v.paused && !v.ended && !window._allowUserPause && !window._isSeeking &&
                v.readyState >= 2 && v.currentTime < (v.duration || Infinity) - 0.8 &&
                Date.now() - lastAdvanceAt > 12000) {
                lastAdvanceAt = Date.now();
                console.log("[enetHelper] 检测到时间轴卡死，执行后台轻微踢活(微快进0.1s)...");
                try {
                    v.currentTime += 0.1;
                } catch (_) {}
                window._studyAssistantPlay && window._studyAssistantPlay(v);
            }

            // 自动播放
            if (v.paused && !v.ended && v.currentTime < (v.duration || 999999) - 0.8 && !window._allowUserPause && !window._isSeeking) {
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
                        }, 400);
                    }
                };
            `], { type: 'application/javascript' });
            var backgroundWorker = new Worker(URL.createObjectURL(workerBlob));
            backgroundWorker.onmessage = function () {
                runBackgroundWatchdogTick();
            };
            backgroundWorker.postMessage('start');
            console.log("[enetHelper] 独立 Web Worker 后台不受控时钟已就绪");
        } catch (e) {
            console.warn("[enetHelper] Worker 创建异常，回退常规定时器", e);
            setInterval(runBackgroundWatchdogTick, 500);
        }

        // 定期重新断言属性覆写 (防止前端框架二次重写)
        setInterval(function () {
            try {
                Object.defineProperty(document, 'hidden', { get: function () { return false; }, configurable: true });
                Object.defineProperty(document, 'visibilityState', { get: function () { return 'visible'; }, configurable: true });
                document.hasFocus = function () { return true; };
            } catch (e) {}
        }, 1500);

        console.log("[enetHelper 内核] 核心防护与注入完成");
    })();

    // =========================================================================
    // 1. 配置管理与数据持久化
    // =========================================================================
    var config = {
        enabled: localStorage.getItem('enet_master_enabled') !== 'false',
        speed: parseFloat(localStorage.getItem('enet_custom_speed') || '1.0'),
        autoNext: localStorage.getItem('enet_auto_next') !== 'false',
        crossCourse: localStorage.getItem('enet_cross_course') !== 'false',
        autoMute: localStorage.getItem('enet_auto_mute') !== 'false'
    };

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
    // 2. 播放动作执行器
    // =========================================================================
    window._studyAssistantPlay = function (video) {
        if (!config.enabled || window._allowUserPause || window._isSeeking || video.ended || !video.paused ||
            video._studyPlayPending || Date.now() < (video._studyRetryAfter || 0)) return;

        // 保持软静音 / 真实 unmuted 状态
        if (window._enetGainNode) {
            window._enetGainNode.gain.value = config.autoMute ? 0.0 : 1.0;
            video.muted = false;
        } else if (config.autoMute) {
            video.muted = false;
            video.volume = 0.0001;
        }

        if (video.readyState < 2) return;

        video._studyPlayPending = true;
        try {
            Promise.resolve(video.play()).then(function () {
                video._studyPlayPending = false;
                if (window._enetAudioCtx && window._enetAudioCtx.state === 'suspended') {
                    window._enetAudioCtx.resume().catch(function () {});
                }
            }).catch(function () {
                video._studyPlayPending = false;
                video._studyRetryAfter = Date.now() + 1500;
                showStatus('自动播放受阻，请在页面任意位置点击一次激活');
            });
        } catch (_) {
            video._studyPlayPending = false;
            video._studyRetryAfter = Date.now() + 1500;
        }
    };

    // =========================================================================
    // 3. 业务调度：详情页与播放页独立逻辑
    // =========================================================================
    var isNavigating = false;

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

    // 主巡检定时调度 (每 600ms 检查一次当前页面状态)
    setInterval(function () {
        createUI();

        var pathname = window.location.pathname;

        if (pathname.includes('/courses/detail')) {
            handleDetailPage();
        } else if (pathname.includes('/courses/watch')) {
            handleWatchPage();
        }
    }, 600);

    // =========================================================================
    // 3.1 专题课程目录页处理逻辑 (/courses/detail)
    // =========================================================================
    function handleDetailPage() {
        var topicId = getCurrentTopicId();
        if (!topicId) return;

        // 尝试从 DOM 中搜集课程列表卡片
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

            // 注入“一键全自动连播本专题”快捷按钮
            injectDetailStartButton(topicId, courses);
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

    function injectDetailStartButton(topicId, courses) {
        if (document.getElementById('enet-auto-start-banner')) return;
        var headerSection = document.querySelector('main h2')?.parentElement;
        if (!headerSection) return;

        var uncompleted = courses.filter(function (c) { return !c.completed; });
        var targetCourse = uncompleted[0] || courses[0];

        var banner = document.createElement('div');
        banner.id = 'enet-auto-start-banner';
        banner.style.cssText = 'margin-top: 14px; padding: 12px 16px; background: linear-gradient(135deg, #0284c7, #0369a1); border-radius: 10px; color: #fff; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);';

        var titleSpan = document.createElement('div');
        titleSpan.innerHTML = '<strong style="font-size: 14px; display: block; margin-bottom: 2px;">⚡ 学习播放助手就绪</strong><span style="font-size: 12px; opacity: 0.9;">本专题共 ' + courses.length + ' 门课程，待学习 ' + uncompleted.length + ' 门。点击右侧按钮开启跨课自动轮播！</span>';

        var startBtn = document.createElement('button');
        startBtn.type = 'button';
        startBtn.innerText = uncompleted.length > 0 ? '🚀 一键开启跨课连播' : '🔄 重新自动播放全部';
        startBtn.style.cssText = 'padding: 8px 16px; background: #fff; color: #0284c7; font-weight: 700; font-size: 13px; border: none; border-radius: 6px; cursor: pointer; white-space: nowrap; transition: transform 0.15s;';
        startBtn.onmouseover = function () { startBtn.style.transform = 'scale(1.03)'; };
        startBtn.onmouseout = function () { startBtn.style.transform = 'scale(1)'; };
        startBtn.onclick = function () {
            if (!targetCourse) return;
            showStatus('正在自动跳转至第一门课程: ' + targetCourse.title);
            window.location.href = '/courses/watch?courseId=' + encodeURIComponent(targetCourse.id) + '&topicId=' + encodeURIComponent(topicId);
        };

        banner.appendChild(titleSpan);
        banner.appendChild(startBtn);
        headerSection.appendChild(banner);
    }

    // =========================================================================
    // 3.2 视频播放页处理逻辑 (/courses/watch)
    // =========================================================================
    function handleWatchPage() {
        var video = document.querySelector('video');
        var topicId = getCurrentTopicId();
        var courseId = getCurrentCourseId();

        // 如果本地还没有专题课程缓存，主动请求 topic-detail 接口获取
        if (topicId && !getTopicCourses(topicId)) {
            fetchTopicCoursesDirectly(topicId);
        }

        if (!video) {
            showStatus('等待课程视频加载…');
            updateUI(0, 0, '视频加载中', '正在载入');
            return;
        }

        if (!isNavigating && config.enabled) {
            window._studyAssistantPlay(video);
        }

        var duration = video.duration || 0;
        var curTime = video.currentTime || 0;
        var videoPercent = duration > 0 ? (curTime / duration) * 100 : 0;

        // 获取小节列表与当前激活的小节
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
            showStatus('后台常态播放中 · 切换应用/最小化均不会中断');
        }

        // 检查是否播放接近结尾 (>= 99.2% 或 ended 事件)
        if ((videoPercent >= 99.2 || video.ended) && config.autoNext && !isNavigating) {
            isNavigating = true;
            console.log("[enetHelper] 视频已播放完毕，准备自动进入下一节或下一课...");
            handleLessonEnding(video, currentIndex, lessonButtons, topicId, courseId);
        }
    }

    function fetchTopicCoursesDirectly(topicId) {
        if (!topicId) return;
        try {
            fetch('/home/api/future-teacher/course-table/topic-detail?topicId=' + encodeURIComponent(topicId), {
                credentials: 'same-origin'
            }).then(function (res) {
                return res.json();
            }).then(function (json) {
                if (json && json.data && json.data.courses) {
                    saveTopicCourses(topicId, json.data);
                }
            }).catch(function () {});
        } catch (_) {}
    }

    // =========================================================================
    // 3.3 小节切换与跨课自动跳转
    // =========================================================================
    function handleLessonEnding(video, currentIndex, lessonButtons, topicId, courseId) {
        showStatus('小节已学完，等待平台进度同步保存(1.5s)...');

        // 延迟 1.5 秒以确保官方心跳保存完成 (官方在 onEnded 时异步调用 create 上报有效学时)
        setTimeout(function () {
            // 如果还有后续小节
            if (currentIndex >= 0 && currentIndex < lessonButtons.length - 1) {
                var nextBtn = lessonButtons[currentIndex + 1];
                if (nextBtn) {
                    var nextTitle = nextBtn.querySelector('h4')?.innerText || '下一节';
                    showStatus('正在自动切换至: ' + nextTitle);
                    console.log("[enetHelper] 切换到下一小节: ", currentIndex + 1);
                    nextBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    nextBtn.click();

                    setTimeout(function () {
                        isNavigating = false;
                        var v = document.querySelector('video');
                        if (v) {
                            if (window._enetGainNode) {
                                window._enetGainNode.gain.value = config.autoMute ? 0.0 : 1.0;
                                v.muted = false;
                            } else if (config.autoMute) {
                                v.muted = false;
                                v.volume = 0.0001;
                            }
                            if (config.speed) v.playbackRate = config.speed;
                            v.play().catch(function () {});
                        }
                    }, 2000);
                    return;
                }
            }

            // 如果当前课程的小节已经全部播放完毕，触发跨课程连播
            console.log("[enetHelper] 当前课程所有小节已播完，开始执行跨课连播逻辑...");
            handleCrossCourseNext(topicId, courseId);
        }, 1500);
    }

    function handleCrossCourseNext(topicId, currentCourseId) {
        if (!config.crossCourse) {
            showStatus('本课程已全部学完 (跨课连播已关闭)');
            isNavigating = false;
            return;
        }

        if (!topicId) {
            showStatus('本课程已学完，未检测到专题编号，无法自动跨课');
            isNavigating = false;
            return;
        }

        var topicInfo = getTopicCourses(topicId);
        if (!topicInfo || !topicInfo.courses || topicInfo.courses.length === 0) {
            // 如果缓存没有课程列表，返回详情页寻找下一门
            showStatus('正在返回专题目录页选择下一门课程...');
            setTimeout(function () {
                window.location.href = '/courses/detail/?id=future-teacher-topic-' + encodeURIComponent(topicId);
            }, 2500);
            return;
        }

        var courses = topicInfo.courses;
        var curIdx = courses.findIndex(function (c) { return String(c.id) === String(currentCourseId); });

        // 标记当前课程为已完成
        if (curIdx >= 0) {
            courses[curIdx].completed = true;
            saveTopicCourses(topicId, topicInfo);
        }

        // 寻找下一门未完成的课程 (优先从当前课程往后找，没有则从头找)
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
            isNavigating = false;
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
            <!-- 折叠悬浮图标 (简约极光蓝) -->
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
                            <span style="font-size: 10px; background: #e0f2fe; color: #0369a1; padding: 1px 5px; border-radius: 4px; font-weight: 600;">V1.1</span>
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
                    <div style="background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 6px; padding: 7px; margin-bottom: 8px;">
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

                    <!-- 开关控制行 (小节连播 / 跨课连播 / 软静音) -->
                    <div style="display: flex; gap: 4px; margin-bottom: 6px;">
                        <button id="btn-toggle-next" style="flex: 1; padding: 5px 2px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.autoNext ? '#e0f2fe' : '#f8fafc'}; color: ${config.autoNext ? '#0369a1' : '#64748b'}; font-weight: 600;">
                            小节连播: ${config.autoNext ? '开' : '关'}
                        </button>
                        <button id="btn-toggle-cross" style="flex: 1.1; padding: 5px 2px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.crossCourse ? '#e0f2fe' : '#f8fafc'}; color: ${config.crossCourse ? '#0369a1' : '#64748b'}; font-weight: 600;">
                            跨课连播: ${config.crossCourse ? '开' : '关'}
                        </button>
                        <button id="btn-toggle-mute" style="flex: 0.9; padding: 5px 2px; font-size: 10px; border: 1px solid #cbd5e1; border-radius: 5px; cursor: pointer; background: ${config.autoMute ? '#dcfce7' : '#fee2e2'}; color: ${config.autoMute ? '#15803d' : '#b91c1c'}; font-weight: 600;" title="使用WebAudio内部软静音，绝不触发Chromium后台挂起">
                            软静音: ${config.autoMute ? '开' : '关'}
                        </button>
                    </div>

                    <!-- 辅助操作行 (画中画置顶 / 下一小节 / 下一课程) -->
                    <div style="display: flex; gap: 4px; margin-bottom: 6px;">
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

                    <!-- 状态指示底栏 -->
                    <div style="display: flex; justify-content: space-between; align-items: center; font-size: 9px; color: #10b981; padding-top: 4px; border-top: 1px solid #f1f5f9;">
                        <span>● 软静音防挂起激活</span>
                        <span>● Worker时钟守护中</span>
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

        // 面板展开与折叠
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

        // 面板拖动与位置记忆
        initHudDrag(hud);

        // 面板事件监听绑定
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
        // 主开关接管
        var btnMaster = document.getElementById('btn-master-toggle');
        btnMaster.onclick = function () {
            config.enabled = !config.enabled;
            window._masterEnabled = config.enabled;
            localStorage.setItem('enet_master_enabled', String(config.enabled));
            btnMaster.innerText = config.enabled ? '接管中' : '已暂停';
            btnMaster.style.background = config.enabled ? '#0284c7' : '#94a3b8';
            showStatus(config.enabled ? '助手已开启接管' : '助手已暂停接管');
        };

        // 快捷播放/暂停切换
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

        // 小节连播开关
        var btnNext = document.getElementById('btn-toggle-next');
        btnNext.onclick = function () {
            config.autoNext = !config.autoNext;
            localStorage.setItem('enet_auto_next', String(config.autoNext));
            btnNext.innerText = '小节连播: ' + (config.autoNext ? '开' : '关');
            btnNext.style.background = config.autoNext ? '#e0f2fe' : '#f8fafc';
            btnNext.style.color = config.autoNext ? '#0369a1' : '#64748b';
        };

        // 跨课连播开关
        var btnCross = document.getElementById('btn-toggle-cross');
        btnCross.onclick = function () {
            config.crossCourse = !config.crossCourse;
            localStorage.setItem('enet_cross_course', String(config.crossCourse));
            btnCross.innerText = '跨课连播: ' + (config.crossCourse ? '开' : '关');
            btnCross.style.background = config.crossCourse ? '#e0f2fe' : '#f8fafc';
            btnCross.style.color = config.crossCourse ? '#0369a1' : '#64748b';
        };

        // 软静音开关 (更新 WebAudio GainNode)
        var btnMute = document.getElementById('btn-toggle-mute');
        btnMute.onclick = function () {
            config.autoMute = !config.autoMute;
            localStorage.setItem('enet_auto_mute', String(config.autoMute));
            btnMute.innerText = '软静音: ' + (config.autoMute ? '开' : '关');
            btnMute.style.background = config.autoMute ? '#dcfce7' : '#fee2e2';
            btnMute.style.color = config.autoMute ? '#15803d' : '#b91c1c';

            if (window._enetGainNode) {
                window._enetGainNode.gain.value = config.autoMute ? 0.0 : 1.0;
            }
            var v = document.querySelector('video');
            if (v) {
                v.muted = false; // 始终维持 unmuted
                if (!window._enetGainNode) {
                    v.volume = config.autoMute ? 0.0001 : 1.0;
                }
            }
        };

        // 画中画按钮 (PiP)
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

        // 倍速输入与预设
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

        // 手动跳至下一小节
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

        // 手动跳至下一课程
        var btnManualNextCourse = document.getElementById('btn-manual-next-course');
        btnManualNextCourse.onclick = function () {
            var topicId = getCurrentTopicId();
            var courseId = getCurrentCourseId();
            handleCrossCourseNext(topicId, courseId);
        };
    }

    function showStatus(text) {
        var statusEl = document.getElementById('hud-status');
        if (statusEl) {
            statusEl.innerText = text;
            statusEl.title = text;
        }
    }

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

})();
