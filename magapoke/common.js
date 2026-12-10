const MagapokeCommon = (() => {
    'use strict';

    const getTitleId = (url) => {
        if (url.origin !== 'https://pocket.shonenmagazine.com') return null;
        return (
            /^\/title\/(\d+)\/episode\/\d+\/?$/u.exec(url.pathname)?.[1] ?? null
        );
    };

    const parseRemainingSeconds = (text) => {
        const match = /^あと\s*(?:(\d+)\s*時間\s*)?(?:(\d+)\s*分)?$/u.exec(
            text.normalize('NFKC').trim()
        );
        if (!match || (!match[1] && !match[2])) return null;
        const hours = Number(match[1] ?? 0);
        const minutes = Number(match[2] ?? 0);
        if (match[1] && minutes >= 60) return null;
        const seconds = hours * 3600 + minutes * 60;
        return Number.isSafeInteger(seconds) ? seconds : null;
    };

    return { getTitleId, parseRemainingSeconds };
})();
