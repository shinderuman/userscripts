(function () {
    'use strict';

    const { parseCalendarDate, parseLinkDate, startOfDay } =
        unsafeWindow.GistLinkDates;

    const WISHLIST_CONFIG = Object.freeze({
        PRIORITY_MAX: 3,
        DEFAULT_REGISTRATION_DAYS: 180,
        MIN_REGISTRATION_DAYS: 1,
        SKIP_LIST: Object.freeze([]),
        STORAGE_KEY_PREFIX: 'sale_wishlist_priority:',
        SCROLL_OFFSET_RATIO: 1 / 16,
        HIGHLIGHT_DURATION_MS: 2000
    });

    const parsePriorityCache = (stored) => {
        try {
            const cache = JSON.parse(stored);
            if (!cache || typeof cache !== 'object' || Array.isArray(cache)) {
                return {};
            }
            return Object.fromEntries(
                Object.entries(cache).filter(
                    ([, level]) =>
                        Number.isInteger(level) &&
                        level >= 1 &&
                        level <= WISHLIST_CONFIG.PRIORITY_MAX
                )
            );
        } catch {
            return {};
        }
    };

    const formatPriorityText = (text, level) => {
        const title = text.replace(/^🌟+ /u, '');
        return level > 0 ? `${'🌟'.repeat(level)} ${title}` : title;
    };

    const cyclePriority = (cache, href, text) => {
        const level =
            ((cache[href] || 0) + 1) % (WISHLIST_CONFIG.PRIORITY_MAX + 1);
        const nextCache = { ...cache };
        if (level === 0) {
            delete nextCache[href];
        } else {
            nextCache[href] = level;
        }
        return { cache: nextCache, text: formatPriorityText(text, level) };
    };

    const selectPriorityBooks = (books) =>
        books
            .filter((book) => book.priorityLevel > 0)
            .sort((a, b) => b.priorityLevel - a.priorityLevel);

    const selectMonsterBooks = (books) =>
        books.filter((book) => book.text.includes('👹'));

    const parseRegistrationDate = (value) => {
        if (!value || value === '0001-01-01') return null;
        return parseCalendarDate(value);
    };

    const extractRegistrationMetadata = (text, title) => {
        const titleMatch = title?.match(/^created_at=(.*)$/);
        const legacyMatch = text.match(/ \(登録日: (\d{4}-\d{2}-\d{2})\)$/);
        const date = titleMatch?.[1] ?? legacyMatch?.[1] ?? null;

        return {
            text: legacyMatch ? text.slice(0, -legacyMatch[0].length) : text,
            createdAt: parseRegistrationDate(date) ? date : null,
            removeTitle: Boolean(titleMatch)
        };
    };

    const parseRegistrationDays = (value) => {
        const days = Number(value);
        return Number.isSafeInteger(days) &&
            days >= WISHLIST_CONFIG.MIN_REGISTRATION_DAYS
            ? days
            : null;
    };

    const selectLongRegisteredBooks = (books, days, today) => {
        const registrationDays = parseRegistrationDays(days);
        if (registrationDays === null) return [];

        const cutoff = startOfDay(today);
        cutoff.setDate(cutoff.getDate() - registrationDays);
        return books
            .filter((book) => {
                const registered = parseRegistrationDate(book.createdAt);
                return registered !== null && registered <= cutoff;
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    };

    const selectScrollTarget = (books, today) => {
        const cutoff = startOfDay(today);
        let closest = null;
        let latestDate = -Infinity;

        for (const book of books) {
            const releaseDate = parseLinkDate(book.text);
            if (!releaseDate || releaseDate > cutoff) continue;

            if (releaseDate.getTime() > latestDate) {
                latestDate = releaseDate.getTime();
                closest = book;
            }
        }

        return closest;
    };

    const calculateScrollPosition = (scrollY, linkTop, viewportHeight) =>
        scrollY +
        linkTop -
        viewportHeight * WISHLIST_CONFIG.SCROLL_OFFSET_RATIO;

    unsafeWindow.SaleWishlistRules = {
        WISHLIST_CONFIG,
        parsePriorityCache,
        formatPriorityText,
        cyclePriority,
        selectPriorityBooks,
        selectMonsterBooks,
        parseRegistrationDate,
        extractRegistrationMetadata,
        parseRegistrationDays,
        selectLongRegisteredBooks,
        selectScrollTarget,
        calculateScrollPosition
    };
})();
