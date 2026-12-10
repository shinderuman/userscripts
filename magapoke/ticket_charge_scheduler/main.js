(function () {
    'use strict';

    const { getTitleId, parseRemainingSeconds } = MagapokeCommon;
    const {
        calculatePostAt,
        isSameRecoveryTime,
        formatRecoveryMessage,
        formatReservationBadgeTitle,
        formatReservationRows
    } = TicketChargeReservation;
    const { ensureScheduledCharge, listScheduledMessages } = TicketChargeSlack;

    const CONFIG = {
        SELECTORS: {
            TITLE: 'h1.p-episode__comic-ttl',
            CHARGE: '.p-episode__charge-txt',
            EPISODE_INFO_ITEM: '.p-episode__info-item'
        },
        RESERVATION_BADGE_CLASS: 'magapoke-slack-reservation',
        RESERVATION_DIALOG_TITLE: 'Slackの予約一覧',
        STYLES: {
            BADGE: {
                display: 'block',
                minWidth: '0',
                padding: '2px 7px',
                border: '1px solid #a7cdb3',
                borderRadius: '6px',
                backgroundColor: '#eaf6ed',
                color: '#165933',
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: '12px',
                fontWeight: '700',
                lineHeight: '16px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
            },
            DIALOG: {
                boxSizing: 'border-box',
                width: 'min(36rem, calc(100vw - 32px))',
                maxHeight: '80vh',
                padding: '16px 20px',
                border: '1px solid #c5cbd1',
                borderRadius: '10px',
                background: '#fff',
                color: '#222',
                fontSize: '14px',
                lineHeight: '1.5'
            },
            DIALOG_HEADER: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                marginBottom: '12px'
            },
            CLOSE_BUTTON: {
                border: '1px solid #c5cbd1',
                borderRadius: '6px',
                background: '#fff',
                color: 'inherit',
                padding: '3px 8px',
                cursor: 'pointer'
            },
            RESERVATION_LIST: { listStyle: 'none', margin: '0', padding: '0' },
            RESERVATION_ROW: {
                borderTop: '1px solid #e2e5e8',
                padding: '10px 0',
                overflowWrap: 'anywhere'
            },
            RESERVATION_DATE: { color: '#555' },
            RESERVATION_LINK: { color: '#174c92', textDecoration: 'underline' }
        }
    };

    const STATE = {
        context: null,
        reservationBadge: null,
        lastRemaining: undefined,
        pending: null,
        badgeTimer: undefined,
        confirmedUntil: 0
    };

    const createReservationBadge = () => {
        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = CONFIG.RESERVATION_BADGE_CLASS;
        badge.textContent = 'Slack予約済み';
        badge.setAttribute('aria-haspopup', 'dialog');
        badge.addEventListener('click', showScheduledMessages);
        Object.assign(badge.style, CONFIG.STYLES.BADGE);
        return badge;
    };

    const observeCharge = () => {
        new MutationObserver(checkCharge).observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributeFilter: ['class']
        });
        checkCharge();
    };

    const checkCharge = () => {
        const observed = readCharge();
        if (!observed?.remaining) {
            STATE.reservationBadge.remove();
            return;
        }

        const { title, url, charge, remaining } = observed;
        if (remaining === STATE.lastRemaining) {
            placeReservationBadge(charge);
            return;
        }
        STATE.lastRemaining = remaining;

        const postAt = calculatePostAt(remaining, Date.now());
        if (postAt === null) return;
        if (STATE.pending && isSameRecoveryTime(postAt, STATE.pending.postAt)) {
            placeReservationBadge(charge);
            return;
        }

        clearTimeout(STATE.badgeTimer);
        STATE.confirmedUntil = 0;
        STATE.reservationBadge.remove();
        STATE.pending = {
            titleId: STATE.context.titleId,
            channel: STATE.context.channelId,
            postAt,
            text: formatRecoveryMessage(title, url)
        };
        void reserveCharge(STATE.pending);
    };

    const readCharge = () => {
        const url = new URL(location.href);
        if (getTitleId(url) !== STATE.context.titleId) return null;

        const title = document
            .querySelector(CONFIG.SELECTORS.TITLE)
            ?.textContent.trim();
        if (!title) return null;

        const charge = document.querySelector(CONFIG.SELECTORS.CHARGE);
        const remaining = parseRemainingSeconds(charge?.textContent ?? '');
        return { title, url, charge, remaining };
    };

    const reserveCharge = async (pending) => {
        const { locks, token } = STATE.context;
        try {
            const confirmed = await locks.request(
                `magapoke:ticket-charge:${pending.titleId}`,
                () =>
                    STATE.pending === pending
                        ? ensureScheduledCharge(token, pending)
                        : null
            );
            if (confirmed && STATE.pending === pending) {
                showReservationBadge(confirmed);
            }
        } catch (error) {
            console.warn(
                '[マガポケ] Slackの予約結果を確認できませんでした',
                error
            );
        }
    };

    const showReservationBadge = ({ postAt, channel }) => {
        const expiresIn = postAt * 1000 - Date.now();
        if (expiresIn <= 0) return;

        STATE.reservationBadge.title = formatReservationBadgeTitle(
            postAt,
            channel
        );
        STATE.confirmedUntil = postAt;
        const observed = readCharge();
        if (observed?.remaining) placeReservationBadge(observed.charge);
        STATE.badgeTimer = setTimeout(
            () => STATE.reservationBadge.remove(),
            expiresIn
        );
    };

    const placeReservationBadge = (charge) => {
        if (STATE.confirmedUntil * 1000 <= Date.now()) return;
        const info = charge?.closest(CONFIG.SELECTORS.EPISODE_INFO_ITEM);
        if (info && info.lastElementChild !== STATE.reservationBadge)
            info.append(STATE.reservationBadge);
    };

    const showScheduledMessages = async () => {
        const { token, channelId } = STATE.context;
        const { dialog, content } = createReservationDialog();
        document.body.append(dialog);
        dialog.showModal();

        try {
            const messages = await listScheduledMessages(token, channelId);
            if (dialog.open) displayScheduledMessages(content, messages);
        } catch (error) {
            if (dialog.open)
                content.textContent = 'Slackの予約一覧を取得できませんでした。';
            console.error(
                '[マガポケ] Slackの予約一覧を取得できませんでした',
                error
            );
        }
    };

    const createReservationDialog = () => {
        const dialog = document.createElement('dialog');
        dialog.setAttribute('aria-label', CONFIG.RESERVATION_DIALOG_TITLE);
        dialog.setAttribute('closedby', 'any');
        Object.assign(dialog.style, CONFIG.STYLES.DIALOG);
        const header = document.createElement('div');
        Object.assign(header.style, CONFIG.STYLES.DIALOG_HEADER);
        const heading = document.createElement('strong');
        heading.textContent = CONFIG.RESERVATION_DIALOG_TITLE;
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '閉じる';
        Object.assign(close.style, CONFIG.STYLES.CLOSE_BUTTON);
        close.addEventListener('click', () => dialog.close());
        header.append(heading, close);

        const content = document.createElement('div');
        content.setAttribute('aria-live', 'polite');
        content.textContent = '読み込み中…';
        dialog.append(header, content);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        return { dialog, content };
    };

    const displayScheduledMessages = (content, messages) => {
        if (!messages.length) {
            content.textContent = '配信待ちの予約はありません。';
            return;
        }

        const list = document.createElement('ul');
        Object.assign(list.style, CONFIG.STYLES.RESERVATION_LIST);
        for (const { date, title, url } of formatReservationRows(messages)) {
            const row = document.createElement('li');
            Object.assign(row.style, CONFIG.STYLES.RESERVATION_ROW);
            const dateLabel = document.createElement('div');
            Object.assign(dateLabel.style, CONFIG.STYLES.RESERVATION_DATE);
            dateLabel.textContent = date;
            const message = document.createElement(url ? 'a' : 'div');
            message.textContent = title;
            if (url) {
                message.href = url;
                Object.assign(message.style, CONFIG.STYLES.RESERVATION_LINK);
            }
            row.append(dateLabel, message);
            list.append(row);
        }
        content.replaceChildren(list);
    };

    const getSchedulerContext = () => {
        const titleId = getTitleId(new URL(location.href));
        if (!titleId) return null;

        const slack =
            typeof userscriptsConfig === 'undefined'
                ? null
                : userscriptsConfig.slack;
        const { token, comicChannelId: channelId } = slack ?? {};
        const locks = navigator.locks;
        if (!token || !channelId || !locks) {
            console.warn(
                '[マガポケ] Slack設定またはブラウザのWeb Locksが利用できません'
            );
            return null;
        }

        return { titleId, token, channelId, locks };
    };

    const initializeMagapokeTicketChargeScheduler = () => {
        STATE.context = getSchedulerContext();
        if (!STATE.context) return;

        STATE.reservationBadge = createReservationBadge();
        observeCharge();
        console.log('🚀 Magapoke Ticket Charge Scheduler が読み込まれました');
    };

    initializeMagapokeTicketChargeScheduler();
})();
