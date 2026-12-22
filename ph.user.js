// ==UserScript==
// @name         Pornhub Enhancer - Hide Short Videos + Force Highest Quality
// @namespace    https://github.com/bubblepopcorned/tampermonkey
// @version      1.0.0
// @description  Hide videos under 3 minutes and automatically select the highest available quality on Pornhub.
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
    const MIN_DURATION_SECONDS = 180; // 3 minutes
    const QUALITY_CHECK_INTERVAL = 800;
    const QUALITY_MAX_TRIES = 12;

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
        return /view_video\.php|\/embed\//i.test(location.pathname) ||
               !!document.querySelector('#player, .mgp_videoWrapper, video[src], .video-player');
    }

    // ====================== HIDE SHORT VIDEOS ======================
    function hideShortVideos() {
        const durationElements = document.querySelectorAll(`
            .duration,
            .videoDuration,
            span.duration,
            .marker-overlays .duration,
            [class*="duration"]
        `);

        durationElements.forEach(el => {
            const seconds = parseDuration(el.textContent);
            if (seconds === null || seconds >= MIN_DURATION_SECONDS) return;

            const item = el.closest(`
                li.pcVideoListItem,
                li.videoBox,
                .videoBox,
                .phimage,
                .videoWrapper,
                [data-video-id],
                li
            `);

            if (item && item.style.display !== 'none') {
                item.style.display = 'none';
            }
        });
    }

    // ====================== FORCE HIGHEST QUALITY ======================
    let qualityTries = 0;

    function forceHighestQuality() {
        if (!isVideoPage() || qualityTries >= QUALITY_MAX_TRIES) return false;

        const options = document.querySelectorAll(`
            .mgp_quality li,
            .mhp1138_quality li,
            .quality-selector li,
            .xp-quality li,
            [class*="quality"] li,
            .qualities li
        `);

        if (options.length === 0) {
            qualityTries++;
            return false;
        }

        let bestOption = null;
        let bestResolution = 0;

        options.forEach(opt => {
            const text = (opt.textContent || '').toLowerCase();
            const match = text.match(/(\d{3,4})p/);
            if (match) {
                const res = parseInt(match[1], 10);
                if (res > bestResolution) {
                    bestResolution = res;
                    bestOption = opt;
                }
            }
        });

        if (bestOption && !bestOption.classList.contains('active') && !bestOption.classList.contains('selected')) {
            bestOption.click();
            console.log(`[Pornhub Enhancer] Quality set to ${bestResolution}p`);
            return true;
        }

        return false;
    }

    function startQualityEnforcer() {
        qualityTries = 0;

        const tryForce = () => {
            const success = forceHighestQuality();
            if (!success && qualityTries < QUALITY_MAX_TRIES) {
                setTimeout(tryForce, QUALITY_CHECK_INTERVAL);
            }
        };

        setTimeout(tryForce, 1000);
    }

    // ====================== MAIN LOGIC ======================
    function run() {
        hideShortVideos();

        if (isVideoPage()) {
            startQualityEnforcer();
        }
    }

    // Initial run
    run();

    // Observe DOM changes (infinite scroll / player load)
    let debounceTimer = null;
    const observer = new MutationObserver(() => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            hideShortVideos();
            if (isVideoPage()) {
                forceHighestQuality();
            }
        }, 200);
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // Handle SPA navigation
    let lastUrl = location.href;
    setInterval(() => {
        if (location.href !== lastUrl) {
            lastUrl = location.href;
            qualityTries = 0;
            setTimeout(run, 700);
        }
    }, 1000);

})();
