(function (global) {
  'use strict';

  var CHANNEL_NAME = 'apsil_replay_video_sync_v1';
  var root = document.getElementById('popoutRoot');
  var videoEl = document.getElementById('popoutVideo');
  var trackLbl = document.getElementById('popoutTrackLabel');
  var emptyEl = document.getElementById('popoutEmpty');
  var hudEl = document.getElementById('popoutHud');
  var btnCrop = document.getElementById('btnPopoutCrop');
  var btnMute = document.getElementById('btnPopoutMute');
  var btnDock = document.getElementById('btnPopoutDock');

  var channel = (typeof BroadcastChannel === 'function') ? new BroadcastChannel(CHANNEL_NAME) : null;
  var activeObjectUrl = null;
  var currentCrop = 'fit';

  function releaseUrl() {
    if (activeObjectUrl) {
      try { URL.revokeObjectURL(activeObjectUrl); } catch (_e) {}
      activeObjectUrl = null;
    }
  }

  function applyCrop(mode) {
    currentCrop = (mode === 'focus169') ? 'focus169' : 'fit';
    if (root) root.setAttribute('data-video-crop', currentCrop);
    if (btnCrop) btnCrop.textContent = currentCrop === 'focus169' ? '16:9' : 'Fit';
  }

  function syncMuteBtn() {
    if (!btnMute || !videoEl) return;
    btnMute.classList.toggle('active', Boolean(videoEl.muted));
    btnMute.textContent = videoEl.muted ? 'Muted' : 'Mute';
  }

  function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'video_attach') {
      releaseUrl();
      if (videoEl) {
        if (msg.file instanceof Blob) {
          activeObjectUrl = URL.createObjectURL(msg.file);
          videoEl.src = activeObjectUrl;
          videoEl.load();
        }
        videoEl.muted = Boolean(msg.muted);
        syncMuteBtn();
      }
      applyCrop(msg.cropMode);
      if (trackLbl) trackLbl.textContent = String(msg.label || 'Local Video');
      if (emptyEl) emptyEl.classList.add('hidden');
      return;
    }
    if (msg.type === 'video_detach') {
      if (videoEl) {
        try { videoEl.pause(); } catch (_e) {}
        videoEl.removeAttribute('src');
        videoEl.load();
      }
      releaseUrl();
      if (trackLbl) trackLbl.textContent = 'No video attached';
      if (emptyEl) emptyEl.classList.remove('hidden');
      return;
    }
    if (msg.type === 'video_sync' && videoEl) {
      if (typeof msg.cropMode === 'string') applyCrop(msg.cropMode);
      if (typeof msg.muted === 'boolean') {
        videoEl.muted = msg.muted;
        syncMuteBtn();
      }
      if (typeof msg.playbackRate === 'number' && isFinite(msg.playbackRate) && msg.playbackRate > 0) {
        var r = Math.max(0.25, Math.min(4.0, msg.playbackRate));
        if (Math.abs(videoEl.playbackRate - r) > 0.01) videoEl.playbackRate = r;
      }
      if (typeof msg.targetSec === 'number' && isFinite(msg.targetSec) && msg.targetSec >= 0) {
        var drift = Math.abs((videoEl.currentTime || 0) - msg.targetSec);
        if (msg.forceSeek || drift > 0.12) {
          try { videoEl.currentTime = msg.targetSec; } catch (_e) {}
        }
      }
      if (msg.outOfRange) {
        if (!videoEl.paused) { try { videoEl.pause(); } catch (_e) {} }
      } else if (msg.playing) {
        if (videoEl.paused && videoEl.readyState >= 2) {
          var p = videoEl.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
      } else {
        if (!videoEl.paused) { try { videoEl.pause(); } catch (_e) {} }
      }
      if (hudEl) {
        if (msg.hudVisible && msg.hudText) {
          hudEl.textContent = String(msg.hudText);
          hudEl.classList.remove('hidden');
        } else {
          hudEl.classList.add('hidden');
        }
      }
    }
  }

  if (channel) {
    channel.onmessage = function (ev) { handleMessage(ev && ev.data); };
    channel.postMessage({ type: 'popout_ready' });
  }

  if (btnCrop) {
    btnCrop.addEventListener('click', function () {
      var next = currentCrop === 'focus169' ? 'fit' : 'focus169';
      applyCrop(next);
      if (channel) channel.postMessage({ type: 'popout_crop', cropMode: next });
    });
  }

  if (btnMute && videoEl) {
    btnMute.addEventListener('click', function () {
      videoEl.muted = !videoEl.muted;
      syncMuteBtn();
      if (channel) channel.postMessage({ type: 'popout_mute', muted: videoEl.muted });
    });
  }

  if (btnDock) {
    btnDock.addEventListener('click', function () {
      if (channel) channel.postMessage({ type: 'popout_dock' });
      try { global.close(); } catch (_e) {}
    });
  }

  global.addEventListener('beforeunload', function () {
    releaseUrl();
    if (channel) {
      try { channel.postMessage({ type: 'popout_closed' }); } catch (_e) {}
      try { channel.close(); } catch (_e) {}
    }
  });
})(window);
