(function () {
    'use strict';

    const { createButton, createContainer } = unsafeWindow.GistUI;
    const {
        LINK_DATE_MODES,
        formatCalendarDate,
        resolveBaseDate,
        selectLinksByDate
    } = unsafeWindow.GistLinkDates;

    const SELECTORS = {
        AUTHOR_LINKS:
            '#file-md-readme > article > markdown-accessiblity-table > table > tbody > tr > td:nth-child(2) > a'
    };

    const LINK_ACTIONS = {
        [LINK_DATE_MODES.PAST]: '過去のリンクを開く',
        [LINK_DATE_MODES.UPCOMING]: '基準日以降のリンクを開く',
        [LINK_DATE_MODES.ALL]: 'すべてのリンクを開く'
    };

    const setupUI = () => {
        const container = createContainer();

        const dateLabel = document.createElement('label');
        dateLabel.textContent = '基準日付:';
        dateLabel.style.fontSize = '12px';
        dateLabel.style.color = '#586069';
        dateLabel.style.marginBottom = '5px';

        const baseDateInput = document.createElement('input');
        baseDateInput.type = 'date';
        baseDateInput.value = formatCalendarDate(new Date());
        baseDateInput.style.padding = '5px';
        baseDateInput.style.border = '1px solid #d1d5da';
        baseDateInput.style.borderRadius = '3px';
        baseDateInput.style.marginBottom = '10px';
        baseDateInput.style.width = '100%';

        container.appendChild(dateLabel);
        container.appendChild(baseDateInput);

        for (const [mode, label] of Object.entries(LINK_ACTIONS)) {
            container.appendChild(
                createButton(label, () => openLinks(mode, baseDateInput.value))
            );
        }

        document.body.appendChild(container);
    };

    const openLinks = (mode, dateValue) => {
        const links = Array.from(
            document.querySelectorAll(SELECTORS.AUTHOR_LINKS),
            (link) => ({ href: link.href, text: link.textContent })
        );
        if (links.length === 0) {
            console.warn('対象のリンクが見つかりませんでした');
            return;
        }

        const baseDate = resolveBaseDate(dateValue, new Date());
        const selection = selectLinksByDate(links, mode, baseDate);
        selection.links.forEach((link) => window.open(link.href, '_blank'));

        console.log(
            `処理完了: ${selection.links.length}個のリンクを開きました, ${links.length - selection.links.length}個をスキップしました`
        );
    };

    setupUI();
    console.log('🚀 New Release Checker が初期化されました');
})();
