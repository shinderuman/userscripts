(function () {
    'use strict';

    const parseCalendarDate = (value) => {
        const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) return null;

        const [, year, month, day] = match;
        const date = new Date(`${value}T00:00:00`);
        if (
            date.getFullYear() !== Number(year) ||
            date.getMonth() + 1 !== Number(month) ||
            date.getDate() !== Number(day)
        ) {
            return null;
        }
        return date;
    };

    const formatCalendarDate = (date) => {
        const year = String(date.getFullYear()).padStart(4, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const parseLinkDate = (text) => {
        const match = text.match(/^(?:🌟+ )?\[(\d{4}-\d{2}-\d{2})\]/u);
        return match ? parseCalendarDate(match[1]) : null;
    };

    const startOfDay = (date) => {
        const today = new Date(date.getTime());
        today.setHours(0, 0, 0, 0);
        return today;
    };

    const resolveBaseDate = (value, now) =>
        parseCalendarDate(value) ?? startOfDay(now);

    const LINK_DATE_MODES = Object.freeze({
        PAST: 'past',
        UPCOMING: 'upcoming',
        ALL: 'all'
    });

    const selectLinksByDate = (links, mode, baseDate, skipList = []) => {
        const selected = [];
        let skippedByKeyword = 0;
        const cutoff = startOfDay(baseDate);

        for (const link of [...links].reverse()) {
            const date = parseLinkDate(link.text);
            if (!date) continue;

            if (skipList.some((keyword) => link.text.includes(keyword))) {
                skippedByKeyword++;
                continue;
            }

            if (
                mode === LINK_DATE_MODES.ALL ||
                (mode === LINK_DATE_MODES.PAST && date < cutoff) ||
                (mode === LINK_DATE_MODES.UPCOMING && date >= cutoff)
            ) {
                selected.push(link);
            }
        }

        return { links: selected, skippedByKeyword };
    };

    unsafeWindow.GistLinkDates = {
        LINK_DATE_MODES,
        parseCalendarDate,
        formatCalendarDate,
        parseLinkDate,
        startOfDay,
        resolveBaseDate,
        selectLinksByDate
    };
})();
