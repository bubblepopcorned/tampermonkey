// ==UserScript==
// @name         Pornhub Enhancer - Hide Short Videos + Force Highest Quality + Upload Time
// @namespace    https://github.com/bubblepopcorned/tampermonkey
// @downloadURL  https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @updateURL    https://raw.githubusercontent.com/bubblepopcorned/tampermonkey/main/ph.user.js
// @version      1.7.0
// @match        *://*.pornhub.com/*
// @match        *://*.pornhub.org/*
// @match        *://*.pornhubpremium.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const MIN_SECONDS = 180, MIN_Q = 480;
    const CARD = '.js-video-element, li.pcVideoListItem, li.videoBox';
    const done = new WeakSet();
    const queue = [];
    let active = 0;

    function formatAge(date) {
        const min = Math.max(0, Math.floor((Date.now() - date) / 60000));
        if (min < 60) return `${min} menit lalu`;
        if (min < 1440) return `${Math.floor(min / 60)} jam lalu`;
        const d = Math.floor(min / 1440);
        if (d < 30) return `${d} hari lalu`;
        if (d < 365) return `${Math.floor(d / 30)} bulan lalu`;
        return `${Math.floor(d / 365)} tahun lalu`;
    }

    async function runQueue() {
        if (active >= 2 || !queue.length) return;
        active++;
        const card = queue.shift();
        try {
            const link = card.querySelector('a[href*="view_video"]');
            if (link) {
                const html = await (await fetch(link.href)).text();
                const date = html.match(/"uploadDate"\s*:\s*"([^"]+)"/);
                const q = Math.max(0, ...[...html.matchAll(/"quality"\s*:\s*"(\d{3,4})"/g)].map(m => Number(m[1])));
                if (q && q < MIN_Q) card.style.display = 'none';
                const text = [q && `${q}p`, date && formatAge(new Date(date[1]))].filter(Boolean).join(' • ');
                if (text && !card.querySelector('.ph-upload-time')) {
                    const badge = document.createElement('div');
                    badge.className = 'ph-upload-time';
                    badge.textContent = text;
                    badge.style.cssText = 'display:block;clear:both;width:100%;color:#aaa;font-size:12px;line-height:18px;white-space:nowrap;';
                    (card.querySelector('.underThumb') || card).appendChild(badge);
                }
            }
        } catch (e) {
            console.log('[Enhancer] gagal ambil data', e);
        }
        active--;
        runQueue();
    }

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
        const seconds = dur.textContent.trim().split(':').reduce((t, n) => t * 60 + Number(n), 0);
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
