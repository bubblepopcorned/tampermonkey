// ==UserScript==
// @name         Pornhub Enhancer - Hide Short Videos + Force Highest Quality + Upload Time
// @namespace    https://github.com/bubblepopcorned/tampermonkey
// @downloadURL  https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @updateURL    https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @version      1.2.0
// @description  Hide videos under 3 minutes, force highest quality, and show upload time next to uploader name (local only - optimized).
// @author       Your Name
// @match        *://*.pornhub.com/*
// @match        *://*.pornhub.org/*
// @match        *://*.pornhubpremium.com/*
// @icon         https://www.pornhub.com/favicon.ico
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // ====================== CONFIG ======================
    const MIN_DURATION_SECONDS = 180; // 3 menit
    const QUALITY_MAX_TRIES = 10;
    const QUALITY_INTERVAL = 900;
    const PROCESS_DELAY = 450; // semakin besar semakin ringan

    // ====================== STATE ======================
    const processedItems = new WeakSet();
    let qualityTries = 0;
    let processTimer = null;
    let lastUrl = location.href;

    // ====================== UTILITIES ======================
    function parseDuration(text) {
        if (!text) return null;
        const clean = text.trim().replace(/[^0-9:]/g, '');
        const parts = clean.split(':').map(Number);
        if (parts.some(isNaN)) return null;
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        return null;
    }

    function isVideoPage() {
        return /view_video\.php|\/embed\//i.test(location.pathname);
    }

    // ====================== HIDE SHORT VIDEOS ======================
    function hideShortVideos() {
        const els = document.querySelectorAll('.duration, .videoDuration, span.duration, .marker-overlays .duration');
        els.forEach(el => {
            const seconds = parseDuration(el.textContent);
            if (seconds === null || seconds >= MIN_DURATION_SECONDS) return;

            const item = el.closest('li.pcVideoListItem, li.videoBox, .videoBox, .phimage, [data-video-id]');
            if (item) item.style.display = 'none';
        });
    }

    // ====================== UPLOAD TIME (LOCAL ONLY) ======================
    function addUploadTime() {
        const items = document.querySelectorAll('li.pcVideoListItem, li.videoBox, .videoBox, [data-video-id]');

        for (const item of items) {
            if (processedItems.has(item)) continue;

            const timeEl = item.querySelector('.videoUploaded, .uploadedDate, .var-added, .added, [class*="upload"], [class*="added"]');
            const uploaderEl = item.querySelector('.usernameFlood, .usernameLink, .channelLink, a[href*="/model/"], a[href*="/pornstar/"], a[href*="/channels/"], a[href*="/user/"]');

            if (!uploaderEl) {
                processedItems.add(item);
                continue;
            }

            // Cegah duplikat
            if (uploaderEl.parentNode.querySelector('.ph-upload-time')) {
                processedItems.add(item);
                continue;
            }

            let timeText = '';
            if (timeEl) {
                timeText = timeEl.textContent.trim();
            }

            if (timeText) {
                const badge = document.createElement('span');
                badge.className = 'ph-upload-time';
                badge.textContent = ` • ${timeText}`;
                badge.style.cssText = 'color:#aaa;font-size:12px;margin-left:5px;font-weight:normal;';
                uploaderEl.parentNode.insertBefore(badge, uploaderEl.nextSibling);
            }

            processedItems.add(item);
        }
    }

    // ====================== FORCE HIGHEST QUALITY ======================
    function forceHighestQuality() {
        if (!isVideoPage() || qualityTries >= QUALITY_MAX_TRIES) return;

        const options = document.querySelectorAll('.mgp_quality li, .mhp1138_quality li, .quality-selector li, [class*="quality"] li');
        if (options.length === 0) {
            qualityTries++;
            return;
        }

        let bestOption = null;
        let bestRes = 0;

        options.forEach(opt => {
            const match = (opt.textContent || '').match(/(\d{3,4})p/i);
            if (match) {
                const res = parseInt(match[1], 10);
                if (res > bestRes) {
                    bestRes = res;
                    bestOption = opt;
                }
            }
        });

        if (bestOption && !bestOption.classList.contains('active') && !bestOption.classList.contains('selected')) {
            bestOption.click();
            console.log(`[Pornhub Enhancer] Quality set to ${bestRes}p`);
        }
    }

    // ====================== MAIN ======================
    function process() {
        hideShortVideos();
        addUploadTime();
        if (isVideoPage()) forceHighestQuality();
    }

    function scheduleProcess() {
        clearTimeout(processTimer);
        processTimer = setTimeout(process, PROCESS_DELAY);
    }

    function init() {
        process();

        if (isVideoPage()) {
            let tries = 0;
            const interval = setInterval(() => {
                forceHighestQuality();
                tries++;
                if (tries >= QUALITY_MAX_TRIES) clearInterval(interval);
            }, QUALITY_INTERVAL);
        }
    }

    // Observer
    const observer = new MutationObserver(scheduleProcess);
    observer.observe(document.body, { childList: true, subtree: true });

    // SPA navigation
    setInterval(() => {
        if (location.href !== lastUrl) {
            lastUrl = location.href;
            qualityTries = 0;
            setTimeout(init, 600);
        }
    }, 1000);

    // Start
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
