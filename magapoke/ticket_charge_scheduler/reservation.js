const TicketChargeReservation = (() => {
    'use strict';

    const { getTitleId } = MagapokeCommon;

    const CONFIG = {
        RECOVERY_MESSAGE_TITLE: 'マガポケの作品チケットが回復しました',
        RECOVERY_TOLERANCE_MINUTES: 2,
        DISPLAY_TIME_ZONE: 'Asia/Tokyo'
    };

    const calculatePostAt = (remainingSeconds, observedAtMs) => {
        if (!Number.isSafeInteger(remainingSeconds) || remainingSeconds <= 0) {
            return null;
        }

        const postAt = Math.floor(observedAtMs / 1000) + remainingSeconds;
        return Number.isSafeInteger(postAt) ? postAt : null;
    };

    const formatRecoveryMessage = (title, url) => {
        const escapedTitle = title
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;');
        return `${CONFIG.RECOVERY_MESSAGE_TITLE}\n${escapedTitle}\n<${url.origin}${url.pathname}>`;
    };

    const formatReservationBadgeTitle = (postAt, channel) =>
        `${formatReservationDate(postAt)} にSlack配信予定（送信先 ${channel}）\nクリックで予約一覧を表示`;

    const formatReservationDate = (postAt) =>
        `${new Date(Number(postAt) * 1000).toLocaleString('ja-JP', {
            timeZone: CONFIG.DISPLAY_TIME_ZONE
        })}（日本時間）`;

    const findScheduledReservation = (entries, { channel, postAt, titleId }) =>
        entries.find(
            (entry) =>
                entry.channel_id === channel &&
                isSameRecoveryTime(Number(entry.post_at), postAt) &&
                parseRecoveryMessage(entry.text)?.titleId === titleId
        );

    const isSameRecoveryTime = (firstPostAt, secondPostAt) =>
        Math.abs(
            Math.floor(firstPostAt / 60) - Math.floor(secondPostAt / 60)
        ) <= CONFIG.RECOVERY_TOLERANCE_MINUTES;

    const parseRecoveryMessage = (text) => {
        if (typeof text !== 'string') return null;
        const match = /^([^\n]+)\n([\s\S]+)\n<([^<>\s]+)>$/u.exec(text);
        if (match?.[1] !== CONFIG.RECOVERY_MESSAGE_TITLE) return null;

        const [, , escapedTitle, href] = match;
        const url = URL.parse(href);
        if (!url || href !== url.origin + url.pathname) return null;

        const titleId = getTitleId(url);
        if (!titleId) return null;
        const title = escapedTitle
            .replaceAll('&lt;', '<')
            .replaceAll('&gt;', '>')
            .replaceAll('&amp;', '&');
        return { title, url: href, titleId };
    };

    const formatReservationRows = (messages) =>
        [...messages]
            .sort((first, second) => first.post_at - second.post_at)
            .map(({ post_at: postAt, text }) => {
                const episode = parseRecoveryMessage(text);
                return {
                    date: formatReservationDate(postAt),
                    title: episode?.title ?? text,
                    url: episode?.url ?? null
                };
            });

    return {
        calculatePostAt,
        isSameRecoveryTime,
        formatRecoveryMessage,
        formatReservationBadgeTitle,
        findScheduledReservation,
        formatReservationRows
    };
})();
