// ==UserScript==
// @name         Pornhub Enhancer - Hide Short Videos + Force Highest Quality + Upload Time
// @namespace    https://github.com/bubblepopcorned/tampermonkey
// @downloadURL  https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @updateURL    https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @version      1.5.0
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
    const queue = [];
    let active = 0;

    function formatAge(date) {
        const min = Math.max(0, Math.floor((Date.now() - date) / 60000));
        if (min < 60) return `${min} menit lalu`;
        if (min < 1440) return `${Math.floor(min / 60)} jam lalu`;
        const days = Math.floor(min / 1440);
        if (days < 30) return `${days} hari lalu`;
        if (days < 365) return `${Math.floor(days / 30)} bulan lalu`;
        return `${Math.floor(days / 365)} tahun lalu`;
    }

    async function runQueue() {
        if (active >= 2 || !queue.length) return; // maksimal 2 request sekaligus
        active++;
        const card = queue.shift();
        try {
            const link = card.querySelector('a[href*="view_video"]');
            const user = card.querySelector('a.uploaderLink, .usernameWrap a, .videoUploaderBlock a');
            if (link && user) {
                const html = await (await fetch(link.href)).text();
                const m = html.match(/"uploadDate"\s*:\s*"([^"]+)"/);
                if (m && !card.querySelector('.ph-upload-time')) {
                    const badge = document.createElement('span');
                    badge.className = 'ph-upload-time';
                    badge.textContent = ` • ${formatAge(new Date(m[1]))}`;
                    badge.style.cssText = 'color:#aaa;font-size:12px;margin-left:5px;';
                    user.after(badge);
                }
            }
        } catch (e) {
            console.log('[Enhancer] gagal ambil tanggal', e);
        }
        active--;
        runQueue();
    }

    // Ambil data hanya untuk kartu yang terlihat di layar
    const visible = new IntersectionObserver(entries => {
        entries.forEach(e => {
            if (!e.isIntersecting) return;
            visible.unobserve(e.target);
            queue.push(e.target);
            runQueue();
        });
    });

    function processCard(card) {
        if (done.has(card)) return;
        const dur = card.querySelector('.duration .time, .duration, .videoDuration');
        if (!dur) return;
        done.add(card);

        const seconds = dur.textContent.trim().split(':')
            .reduce((total, n) => total * 60 + Number(n), 0);
        if (seconds > 0 && seconds < MIN_SECONDS) card.style.display = 'none';
        else visible.observe(card);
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
