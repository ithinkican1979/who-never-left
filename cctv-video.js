/* 《谁未离场》监控视频帧层（可选模块，R13 接入方案）
 * 作用：当时钟走到某条素材覆盖的区间时，把视频当前帧画进原来的监控 canvas；
 *       其余时间返回 false，交回原有的实时合成渲染。逻辑、索引、双路同步、
 *       证据观察（E05/E06）、结案全部不改。
 * 关闭：地址后加 ?video=0
 *
 * 素材登记格式（改 PLAN 即可，其它不用动）：
 *   { cam:'C1'|'C2', src:'assets/monitor-video/xxx.mp4',
 *     from:'HH:MM:SS', to:'HH:MM:SS',      // 这条素材覆盖哪段游戏时间（片段区间）
 *     anchor:['HH:MM:SS', 2.0],            // 游戏时钟走到 anchor[0] 时，视频正好播到第 2.0 秒
 *     fit:'cover' }                        // cover=居中裁满(默认) | contain=完整画面加黑边
 * 说明：素材播完 -> 定格最后一帧；还没到起点 -> 定格第一帧；不需要循环。
 */
(function(){
  'use strict';
  var W = 480, H = 300;

  // ===== 素材清单（R13 正式包：30 个窗口 = 15 索引 × C1/C2 双机位全部真实监控）=====
  // from/to = replay.html 的片段区间；anchor[0] 为游戏时钟、anchor[1] 为该时刻素材应播到的秒数。
  // 出门素材（16:30 / 17:00 / 17:52）已自带 11 秒空走廊预卷（定格空镜 + 正片），所以从区间起点 0 秒直接播。
  // C1 的 7 个「室内事件时段」走廊无人，统一复用 c1_empty_corridor.mp4（取自 c1_1630_lin_out 前段空镜）。
  // C2 的 16:37 与 16:40 为同一室内画面，复用 c2_1640_chen.mp4。
  var PLAN = [
    // ---- C1 走廊（8 条正片）----
    // 08:05 正片全片都有许知夏，播完定格尾帧她仍在门口；
    // 故用带 5s 空走廊尾巴的 10s 素材，正片结束后定格空走廊，与 C2 的「人已进室内」同步。
    { id:'C1-0805-xu-in',     cam:'C1', src:'assets/monitor-video/c1_0805_xu_in_tail.mp4',
      from:'08:04:58', to:'08:05:12', anchor:['08:04:58', 1.2], fit:'cover' },
    { id:'C1-1612-lin-in',    cam:'C1', src:'assets/monitor-video/c1_1612_lin_in.mp4',
      from:'16:11:58', to:'16:12:12', anchor:['16:11:58', 0], fit:'cover' },
    { id:'C1-1630-lin-out',   cam:'C1', src:'assets/monitor-video/c1_1630_lin_out.mp4',
      from:'16:29:48', to:'16:30:04', anchor:['16:29:48', 0], fit:'cover' },
    { id:'C1-1637-chen-in',   cam:'C1', src:'assets/monitor-video/c1_1637_chen_in.mp4',
      from:'16:36:58', to:'16:37:12', anchor:['16:36:58', 0], fit:'cover' },
    { id:'C1-1700-chen-out',  cam:'C1', src:'assets/monitor-video/c1_1700_chen_out.mp4',
      from:'16:59:48', to:'17:00:04', anchor:['16:59:48', 0], fit:'cover' },
    { id:'C1-1718-zhou-in',   cam:'C1', src:'assets/monitor-video/c1_1718_zhou_in.mp4',
      from:'17:17:58', to:'17:18:12', anchor:['17:17:58', 0], fit:'cover' },
    { id:'C1-1752-zhou-out',  cam:'C1', src:'assets/monitor-video/c1_1752_zhou_out.mp4',
      from:'17:51:48', to:'17:52:04', anchor:['17:51:48', 0], fit:'cover' },
    { id:'C1-1810-lin-in',    cam:'C1', src:'assets/monitor-video/c1_1810_lin_in.mp4',
      from:'18:09:58', to:'18:10:12', anchor:['18:09:58', 0], fit:'cover' },
    // ---- C1 走廊（7 条空镜复用：这些时段室内有事、走廊无人）----
    { id:'C1-1620-empty',     cam:'C1', src:'assets/monitor-video/c1_empty_corridor.mp4',
      from:'16:19:58', to:'16:20:04', anchor:['16:19:58', 0], fit:'cover' },
    { id:'C1-1640-empty',     cam:'C1', src:'assets/monitor-video/c1_empty_corridor.mp4',
      from:'16:39:58', to:'16:40:04', anchor:['16:39:58', 0], fit:'cover' },
    { id:'C1-1720-empty',     cam:'C1', src:'assets/monitor-video/c1_empty_corridor.mp4',
      from:'17:19:58', to:'17:20:04', anchor:['17:19:58', 0], fit:'cover' },
    { id:'C1-1728-empty',     cam:'C1', src:'assets/monitor-video/c1_empty_corridor.mp4',
      from:'17:27:48', to:'17:28:04', anchor:['17:27:48', 0], fit:'cover' },
    { id:'C1-1731-empty',     cam:'C1', src:'assets/monitor-video/c1_empty_corridor.mp4',
      from:'17:30:58', to:'17:31:04', anchor:['17:30:58', 0], fit:'cover' },
    { id:'C1-1739-empty',     cam:'C1', src:'assets/monitor-video/c1_empty_corridor.mp4',
      from:'17:38:54', to:'17:39:08', anchor:['17:38:54', 0], fit:'cover' },
    { id:'C1-1740-empty',     cam:'C1', src:'assets/monitor-video/c1_empty_corridor.mp4',
      from:'17:39:58', to:'17:40:04', anchor:['17:39:58', 0], fit:'cover' },
    // ---- C2 室内（8 条补齐：走廊正片对应的室内画面）----
    // 「进门」类防分身两种做法：
    //  ① 16:12 / 17:18：C2 首帧本就无进门者，anchor 后推 5 秒，C1 正片播完 C2 才开播；
    //  ② 08:05 / 16:37 / 18:10：C2 首帧/全片已有该人，改用带 5 秒空房预卷的 10 秒素材
    //     （_pre.mp4 = 空房底图 5s + 原正片 5s），anchor 回区间起点，前 5s 室内空房、后 5s 人进室内。
    //  16:37 用独立的 c2_1637_chen_pre.mp4，16:40 仍用 c2_1640_chen.mp4，互不干扰。
    { id:'C2-0805-xu-alone',  cam:'C2', src:'assets/monitor-video/c2_0805_xu_alone_pre.mp4',
      from:'08:04:58', to:'08:05:12', anchor:['08:04:58', 0], fit:'cover' },
    { id:'C2-1612-lin-in',    cam:'C2', src:'assets/monitor-video/c2_1612_lin_in.mp4',
      from:'16:11:58', to:'16:12:12', anchor:['16:12:03', 0], fit:'cover' },
    { id:'C2-1630-lin-out',   cam:'C2', src:'assets/monitor-video/c2_1630_lin_out.mp4',
      from:'16:29:48', to:'16:30:04', anchor:['16:29:48', 0], fit:'cover' },
    { id:'C2-1637-chen',      cam:'C2', src:'assets/monitor-video/c2_1637_chen_pre.mp4',
      from:'16:36:58', to:'16:37:12', anchor:['16:36:58', 0], fit:'cover' },
    { id:'C2-1700-chen-out',  cam:'C2', src:'assets/monitor-video/c2_1700_chen_out.mp4',
      from:'16:59:48', to:'17:00:04', anchor:['16:59:48', 0], fit:'cover' },
    { id:'C2-1718-zhou-in',   cam:'C2', src:'assets/monitor-video/c2_1718_zhou_in.mp4',
      from:'17:17:58', to:'17:18:12', anchor:['17:18:03', 0], fit:'cover' },
    { id:'C2-1752-zhou-out',  cam:'C2', src:'assets/monitor-video/c2_1752_zhou_out.mp4',
      from:'17:51:48', to:'17:52:04', anchor:['17:51:48', 0], fit:'cover' },
    { id:'C2-1810-lin-in',    cam:'C2', src:'assets/monitor-video/c2_1810_lin_in_pre.mp4',
      from:'18:09:58', to:'18:10:12', anchor:['18:09:58', 0], fit:'cover' },
    // ---- C2 室内（原有 7 条）----
    { id:'C2-1620-argue',     cam:'C2', src:'assets/monitor-video/c2_1620_argue.mp4',
      from:'16:19:58', to:'16:20:04', anchor:['16:19:58', 0], fit:'cover' },
    { id:'C2-1640-chen',      cam:'C2', src:'assets/monitor-video/c2_1640_chen.mp4',
      from:'16:39:58', to:'16:40:04', anchor:['16:39:58', 0], fit:'cover' },
    { id:'C2-1720-quarrel',   cam:'C2', src:'assets/monitor-video/c2_1720_quarrel.mp4',
      from:'17:19:58', to:'17:20:04', anchor:['17:19:58', 0], fit:'cover' },
    { id:'C2-1728-zhou',      cam:'C2', src:'assets/monitor-video/c2_1728_zhou.mp4',
      from:'17:27:48', to:'17:28:04', anchor:['17:28:00', 2.4], fit:'cover' },
    { id:'C2-1731-xu',        cam:'C2', src:'assets/monitor-video/c2_1731_xu.mp4',
      from:'17:30:58', to:'17:31:04', anchor:['17:31:00', 1.3], fit:'cover' },
    { id:'C2-1739-strike',    cam:'C2', src:'assets/monitor-video/c2_1739_strike.mp4',
      from:'17:38:54', to:'17:39:08', anchor:['17:39:00', 1.3], fit:'cover' },
    { id:'C2-1740-after',     cam:'C2', src:'assets/monitor-video/c2_1740_after.mp4',
      from:'17:39:58', to:'17:40:04', anchor:['17:39:58', 0], fit:'cover' }
  ];

  var enabled = true;
  try { enabled = new URLSearchParams(location.search).get('video') !== '0'; } catch (e) {}

  function toSec(s){
    if (typeof s === 'number') return s;
    var p = String(s).split(':');
    return (+p[0]) * 3600 + (+p[1]) * 60 + (+(p[2] || 0));
  }

  var items = [];
  for (var i = 0; i < PLAN.length; i++){
    var it = PLAN[i];
    items.push({
      id: it.id || ('use' + i), cam: it.cam, src: it.src,
      from: toSec(it.from), to: toSec(it.to),
      anchorSim: toSec(it.anchor[0]), anchorSrc: +it.anchor[1] || 0,
      fit: it.fit || 'cover'
    });
  }

  var media = new Map();      // src -> {video, ready, failed, duration, lastFit}
  var lastT = new Map();      // cam -> 上一次绘制时的时钟
  var activeByCam = new Map();// cam -> src
  var lastInfo = new Map();   // cam -> 供测试查看的状态

  function getMedia(src){
    var m = media.get(src);
    if (m) return m;
    m = { src: src, video: null, ready: false, failed: false, duration: 0 };
    media.set(src, m);
    return m;
  }

  function ensureVideo(m){
    if (m.video || m.failed) return;
    var v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = m.src;
    v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none;';
    v.addEventListener('loadeddata', function(){
      m.ready = true;
      m.duration = isFinite(v.duration) ? v.duration : 0;
    });
    v.addEventListener('error', function(){
      m.failed = true;
      console.warn('监控视频素材加载失败，已回退原画面：' + m.src);
    });
    document.body.appendChild(v);
    m.video = v;
  }

  function pick(cam, t){
    for (var j = 0; j < items.length; j++){
      var it = items[j];
      if (it.cam === cam && t >= it.from && t < it.to) return it;
    }
    return null;
  }

  function drawFrame(ctx, v, fit){
    var vw = v.videoWidth || 1280, vh = v.videoHeight || 720;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (fit === 'contain'){
      var s = Math.min(W / vw, H / vh), dw = vw * s, dh = vh * s;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      var sw = vw, sh = vh, sx = 0, sy = 0;
      if (vw / vh > W / H){ sw = vh * (W / H); sx = (vw - sw) / 2; }
      else { sh = vw / (W / H); sy = (vh - sh) / 2; }
      ctx.drawImage(v, sx, sy, sw, sh, 0, 0, W, H);
    }
    ctx.restore();
  }

  function pauseCam(cam){
    var src = activeByCam.get(cam);
    if (!src) return;
    var m = media.get(src);
    if (m && m.video && !m.video.paused) m.video.pause();
    activeByCam.delete(cam);
  }

  function speedNow(){
    var el = document.getElementById('speed');
    var v = el ? parseFloat(el.value) : 1;
    return v > 0 ? v : 1;
  }

  // 由 replay.html 的 C1/C2.renderAt 调用；返回 true 表示这一帧已由视频层画好
  function cctvVideoDraw(cam, t){
    if (!enabled || !items.length) return false;
    var use = pick(cam, t);
    if (!use){ pauseCam(cam); lastInfo.set(cam, { active: false, t: t }); return false; }

    var m = getMedia(use.src);
    ensureVideo(m);
    if (m.failed || !m.ready || !m.duration){ lastInfo.set(cam, { active: false, t: t, reason: m.failed ? 'load-failed' : 'not-ready' }); return false; } // 未就绪/失败：本帧走原渲染

    var canvas = document.getElementById(cam + '-view');
    if (!canvas) return false;

    var prevT = lastT.get(cam);
    lastT.set(cam, t);
    // 回放是否真的在播放：暂停状态下向前拖动 1~2 秒不应触发视频 play()（否则暂停时画面会自己动）
    var replaying = false;
    try { replaying = !!(window.B03Replay && window.B03Replay.getState && window.B03Replay.getState().playing); } catch (e) {}
    var moving = replaying && prevT !== null && t > prevT && (t - prevT) < 2;
    var speed = speedNow();

    var v = m.video;
    var raw = use.anchorSrc + (t - use.anchorSim);
    var target = raw < 0 ? 0 : (raw > m.duration - 0.04 ? Math.max(0, m.duration - 0.04) : raw);
    // 落在片头定格区（锚点之前）或片尾定格区（播完之后）：一律暂停定格，不 play()，否则片头会反复抖动、片尾会重头循环
    var frozen = raw <= 0 || raw >= m.duration - 0.04;

    if (moving && !frozen && speed <= 4 && !document.hidden){
      v.playbackRate = speed;
      if (v.paused){ var pr = v.play(); if (pr && pr.catch) pr.catch(function(){}); }
      if (Math.abs(v.currentTime - target) > 0.25 + 0.08 * speed){
        try { v.currentTime = target; } catch (e) {}
      }
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - target) > 0.045){
        try { v.currentTime = target; } catch (e) {}
      }
    }

    activeByCam.set(cam, use.src);
    drawFrame(canvas.getContext('2d'), v, use.fit);
    lastInfo.set(cam, { active: true, src: use.src, t: t, target: +target.toFixed(3), cur: +v.currentTime.toFixed(3), paused: v.paused, rate: v.playbackRate, moving: moving, frozen: frozen });
    return true;
  }

  // 暂停/拖动时 seek 是异步的：seek 完成后补画一帧，避免停在旧画面
  media && document.addEventListener('seeked', function(e){
    var v = e.target;
    if (!v || v.tagName !== 'VIDEO') return;
    media.forEach(function(m){
      if (m.video !== v || !m.ready) return;
      activeByCam.forEach(function(src, cam){
        if (src !== m.src || !v.paused) return;
        var canvas = document.getElementById(cam + '-view');
        if (!canvas) return;
        var info = lastInfo.get(cam);
        var use = info && info.active ? pick(cam, info.t) : null;
        drawFrame(canvas.getContext('2d'), v, use ? use.fit : 'cover');
      });
    });
  }, true);

  window.cctvVideoDraw = cctvVideoDraw;
  window.CCTV_VIDEO_DEBUG = {
    enabled: function(){ return enabled; },
    items: function(){ return items.map(function(it){ return { id: it.id, cam: it.cam, src: it.src, from: it.from, to: it.to }; }); },
    info: function(cam){ return lastInfo.get(cam) || { active: false }; },
    media: function(){ var o = {}; media.forEach(function(m, k){ o[k] = { ready: m.ready, failed: m.failed, duration: m.duration, w: m.video ? m.video.videoWidth : 0, h: m.video ? m.video.videoHeight : 0 }; }); return o; }
  };

  // 启动时预热素材（读元数据/首帧）
  if (enabled) items.forEach(function(it){ var m = getMedia(it.src); ensureVideo(m); });
})();
