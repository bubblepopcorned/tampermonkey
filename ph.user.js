// ==UserScript==
// @name         Pornhub Enhancer - Hide Short Videos + Force Highest Quality + Upload Time
// @namespace    https://github.com/bubblepopcorned/tampermonkey
// @downloadURL  https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @updateURL    https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @version      1.1.5
// @description  Hide videos under 3 minutes, force highest quality, and show upload time next to uploader name.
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
    const UPLOAD_TIME_MAX_CONCURRENT = 3;
    const uploadTimeRequests = new Map();
    const uploadTimeQueue = [];
    let activeUploadTimeRequests = 0;
    const UPLOADER_SELECTOR = `
        .usernameFlood,
        .usernameLink,
        .channelLink,
        .uploaderLink,
        a[href*="/model/"],
        a[href*="/models/"],
        a[href*="/pornstar/"],
        a[href*="/channels/"],
        a[href*="/user/"],
        a[href*="/users/"]
    `;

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

    function formatUploadTime(timeEl) {
        const values = [
            timeEl.getAttribute('datetime'),
            timeEl.getAttribute('data-timestamp'),
            timeEl.getAttribute('title'),
            timeEl.getAttribute('aria-label'),
            timeEl.textContent
        ].filter(Boolean);

        for (const value of values) {
            const text = value.trim();
            if (!text) continue;
            if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(text)) continue;

            if (/^(just now|now)$/i.test(text)) return 'just now';
            if (/^yesterday$/i.test(text)) return '1 day ago';

            const relative = text.match(/(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|months?|mos?|years?|yrs?|y)\s*ago/i);
            if (relative) {
                const unit = relative[2].toLowerCase();
                const normalizedUnit = /^(s|sec|secs|second|seconds)$/.test(unit) ? 'second'
                    : /^(m|min|mins|minute|minutes)$/.test(unit) ? 'minute'
                    : /^(h|hr|hrs|hour|hours)$/.test(unit) ? 'hour'
                    : /^(d|day|days)$/.test(unit) ? 'day'
                    : /^(w|week|weeks)$/.test(unit) ? 'week'
                    : /^(mo|mos|month|months)$/.test(unit) ? 'month'
                    : 'year';
                return `${relative[1]} ${normalizedUnit}${relative[1] === '1' ? '' : 's'} ago`;
            }

            const timestamp = /^\d{10,13}$/.test(text)
                ? Number(text) * (text.length === 10 ? 1000 : 1)
                : Date.parse(text);
            if (Number.isNaN(timestamp)) continue;

            const secondsAgo = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
            const units = [
                ['year', 31536000],
                ['month', 2592000],
                ['week', 604800],
                ['day', 86400],
                ['hour', 3600],
                ['minute', 60],
                ['second', 1]
            ];
            const [unit, size] = units.find(([, unitSize]) => secondsAgo >= unitSize) || units[units.length - 1];
            const count = Math.floor(secondsAgo / size);
            return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
        }

        return '';
    }

    function processUploadTimeQueue() {
        while (activeUploadTimeRequests < UPLOAD_TIME_MAX_CONCURRENT && uploadTimeQueue.length > 0) {
            const { url, resolve, reject } = uploadTimeQueue.shift();
            activeUploadTimeRequests++;

            fetch(url, { credentials: 'same-origin' })
                .then(response => {
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    return response.text();
                })
                .then(html => {
                    const page = new DOMParser().parseFromString(html, 'text/html');
                    const addedElement = page.querySelector('.underThumb li.added');
                    resolve(addedElement ? formatUploadTime(addedElement) : '');
                })
                .catch(reject)
                .finally(() => {
                    activeUploadTimeRequests--;
                    processUploadTimeQueue();
                });
        }
    }

    function getUploadTimeFromVideoPage(url) {
        if (!uploadTimeRequests.has(url)) {
            const request = new Promise((resolve, reject) => {
                uploadTimeQueue.push({ url, resolve, reject });
                processUploadTimeQueue();
            });
            uploadTimeRequests.set(url, request);
        }

        return uploadTimeRequests.get(url);
    }

    function addUploadTimeBadge(item, uploaderEl, timeText) {
        if (!timeText || item.dataset.uploadTimeAdded) return;

        const badge = document.createElement('span');
        badge.className = 'phEnhancerUploadTime';
        badge.textContent = ` • ${timeText}`;
        badge.style.cssText = `
            color: #aaa;
            font-size: 12px;
            font-weight: normal;
            margin-left: 4px;
        `;

        uploaderEl.parentNode.insertBefore(badge, uploaderEl.nextSibling);
        item.dataset.uploadTimeAdded = 'true';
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

    // ====================== SHOW UPLOAD TIME NEXT TO UPLOADER ======================
    function addUploadTimeNextToUploader() {
        const items = document.querySelectorAll(`
            li.pcVideoListItem,
            li.videoBox,
            .videoBox,
            .phimage,
            [data-video-id]
        `);

        items.forEach(item => {
            // Hindari memproses dua kali
            if (item.dataset.uploadTimeAdded || item.dataset.uploadTimeFetch) return;

            // Cari elemen waktu upload (berbagai kemungkinan class)
            const timeElements = item.querySelectorAll(`
                .videoUploaded,
                .uploadedDate,
                .videoAdded,
                .addedDate,
                time,
                .time,
                .var-added,
                .video-time,
                [class*="upload"],
                [class*="added"]
            `);

            // Cari nama uploader
            const uploaderEl = item.querySelector(`
                ${UPLOADER_SELECTOR}
            `);

            if (!uploaderEl) return;

            const pageTime = Array.from(timeElements, formatUploadTime).find(Boolean);
            if (pageTime) {
                addUploadTimeBadge(item, uploaderEl, pageTime);
                return;
            }

            let videoUrl = null;
            const videoLink = item.querySelector(`
                a[href*="view_video.php"],
                a[href*="/video/"],
                a.thumbnailTitle,
                a.title
            `);

            if (videoLink) {
                try {
                    videoUrl = new URL(videoLink.href, location.href);
                } catch (error) {
                    videoUrl = null;
                }
            }

            if (!videoUrl) {
                const viewKey = item.dataset.videoVkey ||
                    item.dataset.vkey ||
                    item.getAttribute('data-video-vkey');

                if (viewKey) {
                    videoUrl = new URL('/view_video.php', location.origin);
                    videoUrl.searchParams.set('viewkey', viewKey);
                }
            }

            if (!videoUrl) return;
            if (videoUrl.origin !== location.origin) return;
            if (!videoUrl.pathname.includes('/video/') &&
                !videoUrl.searchParams.has('viewkey')) return;

            item.dataset.uploadTimeFetch = 'pending';
            getUploadTimeFromVideoPage(videoUrl.href)
                .then(timeText => {
                    item.dataset.uploadTimeFetch = 'done';
                    if (!item.isConnected || item.dataset.uploadTimeAdded) return;

                    const currentUploader = item.querySelector(UPLOADER_SELECTOR);
                    if (currentUploader) addUploadTimeBadge(item, currentUploader, timeText);
                })
                .catch(error => {
                    delete item.dataset.uploadTimeFetch;
                    console.warn('[Pornhub Enhancer] Could not load video upload time.', error);
                });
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
        addUploadTimeNextToUploader();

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
            addUploadTimeNextToUploader();
            if (isVideoPage()) {
                forceHighestQuality();
            }
        }, 250);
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
