// ==UserScript==
// @name         Pornhub Enhancer - Hide Short Videos + Force Highest Quality + Upload Time
// @namespace    https://github.com/bubblepopcorned/tampermonkey
// @downloadURL  https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @updateURL    https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @version      1.4.0
// @description  Hide videos under 3 minutes, force highest quality, and show upload time.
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

    const MIN_SECONDS = 180;
    const CARD = '.js-video-element, li.pcVideoListItem, li.videoBox';
    const done = new WeakSet();

    function uploadAge(card) {
        for (const el of card.querySelectorAll('[data-poster], [data-path], [data-webm], img[src]')) {
            for (const name of ['data-poster', 'data-path', 'data-webm', 'src']) {
                const m = (el.getAttribute(name) || '').match(/\/(20\d{2})(\d{2})\/(\d{2})\//);
                if (!m) continue;
                const days = Math.max(0, Math.floor((Date.now() - new Date(m[1], m[2] - 1, m[3])) / 86400000));
                if (days === 0) return 'hari ini';
                if (days < 30) return `${days} hari lalu`;
                if (days < 365) return `${Math.floor(days / 30)} bulan lalu`;
                return `${Math.floor(days / 365)} tahun lalu`;
            }
        }
        return null;
    }

    function processCard(card) {
        if (done.has(card)) return;

        const dur = card.querySelector('.duration .time, .duration, .videoDuration');
        if (!dur) return;

        const seconds = dur.textContent.trim().split(':')
            .reduce((total, n) => total * 60 + Number(n), 0);
        if (seconds > 0 && seconds < MIN_SECONDS) {
            card.style.display = 'none';
            done.add(card);
            return;
        }

        const user = card.querySelector('a.uploaderLink, .usernameWrap a, .videoUploaderBlock a');
        const age = uploadAge(card);
        if (!user || !age) return;

        if (!card.querySelector('.ph-upload-time')) {
            const badge = document.createElement('span');
            badge.className = 'ph-upload-time';
            badge.textContent = ` • ${age}`;
            badge.style.cssText = 'color:#aaa;font-size:12px;margin-left:5px;';
            user.after(badge);
        }
        done.add(card);
    }

    const processAll = () => document.querySelectorAll(CARD).forEach(processCard);

    let timer = null;
    new MutationObserver(records => {
        if (timer) return;
        const relevant = records.some(r => [...r.addedNodes].some(n =>
            n.nodeType === 1 && (n.closest(CARD) || n.querySelector(CARD))));
        if (!relevant) return;
        timer = setTimeout(() => { timer = null; processAll(); }, 500);
    }).observe(document.body, { childList: true, subtree: true });

    function forceQuality() {
        if (!/view_video\.php|\/embed\//.test(location.pathname)) return;
        let tries = 0;
        const interval = setInterval(() => {
            let best = null, bestRes = 0;
            document.querySelectorAll('.mgp_quality li, .mhp1138_quality li').forEach(li => {
                const res = parseInt((li.textContent.match(/(\d{3,4})p/i) || [])[1], 10);
                if (res > bestRes) { best = li; bestRes = res; }
            });
            if (best) best.click();
            if (best || ++tries >= 10) clearInterval(interval);
        }, 900);
    }

    processAll();
    forceQuality();
})();
