(function () {
    'use strict';

    const { createButton, createContainer } = unsafeWindow.GistUI;
    const { LINK_DATE_MODES, selectLinksByDate } = unsafeWindow.GistLinkDates;
    const {
        WISHLIST_CONFIG,
        parsePriorityCache,
        formatPriorityText,
        cyclePriority,
        selectPriorityBooks,
        selectMonsterBooks,
        extractRegistrationMetadata,
        parseRegistrationDays,
        selectLongRegisteredBooks,
        selectScrollTarget,
        calculateScrollPosition
    } = unsafeWindow.SaleWishlistRules;

    const SELECTORS = {
        WISHLIST_ARTICLE: '#file-md-readme > article',
        WISHLIST_LINKS: '#file-md-readme > article > ul > li > a'
    };

    const storageKey = WISHLIST_CONFIG.STORAGE_KEY_PREFIX + location.pathname;
    let registrationDays = WISHLIST_CONFIG.DEFAULT_REGISTRATION_DAYS;

    const STYLES = {
        container: {
            width: '260px',
            maxWidth: 'calc(100vw - 20px)',
            boxSizing: 'border-box',
            top: 'max(10px, calc(50% - 120px))',
            transform: 'none'
        },
        panel: {
            backgroundColor: '#161b22',
            border: '1px solid #30363d',
            borderRadius: '6px',
            padding: '16px',
            marginBottom: '16px',
            color: '#c9d1d9'
        },
        panelTitle: {
            margin: '0 0 12px 0',
            fontSize: '16px'
        },
        panelList: {
            listStyle: 'none',
            padding: '0',
            margin: '0'
        },
        panelItem: {
            padding: '4px 0'
        },
        panelLink: {
            color: '#58a6ff',
            textDecoration: 'none'
        },
        scrollButton: {
            backgroundColor: '#28a745'
        },
        highlight: {
            backgroundColor: '#ffffcc',
            transition: 'background-color 0.3s'
        }
    };

    const PANEL_CONFIGS = {
        priority: {
            id: 'priority-panel',
            label: '優先パネル表示',
            title: '🌟 優先リスト',
            titleColor: '#f0883e',
            buttonColor: '#f0883e',
            filterFn: selectPriorityBooks
        },
        monster: {
            id: 'monster-panel',
            label: 'モンスターコミックス👹表示',
            title: '👹 モンスターコミックス',
            titleColor: '#8957e5',
            buttonColor: '#8957e5',
            filterFn: selectMonsterBooks
        },
        registration: {
            id: 'registration-panel',
            label: '長期登録パネル表示',
            title: '長期登録リスト',
            titleColor: '#2ea8a3',
            buttonColor: '#287e7a',
            filterFn: (books) =>
                selectLongRegisteredBooks(books, registrationDays, new Date())
        }
    };

    const LINK_ACTIONS = {
        [LINK_DATE_MODES.PAST]: '過去のリンクを開く',
        [LINK_DATE_MODES.UPCOMING]: '今日以降のリンクを開く',
        [LINK_DATE_MODES.ALL]: 'すべてのリンクを開く'
    };

    let priorityCache = (() => {
        try {
            return parsePriorityCache(localStorage.getItem(storageKey));
        } catch {
            return {};
        }
    })();

    const getWishlistBooks = () =>
        Array.from(
            document.querySelectorAll(SELECTORS.WISHLIST_LINKS),
            (link) => ({
                element: link,
                href: link.href,
                text: link.textContent,
                createdAt: link.dataset.createdAt,
                priorityLevel: priorityCache[link.href] || 0
            })
        );

    const setupUI = () => {
        const container = createContainer(STYLES.container);
        const registrationLabel = document.createElement('label');

        for (const config of Object.values(PANEL_CONFIGS)) {
            container.appendChild(
                createButton(
                    config.label,
                    function () {
                        const opened = togglePanel(this, config);
                        if (config === PANEL_CONFIGS.registration) {
                            registrationLabel.style.display = opened
                                ? 'flex'
                                : 'none';
                        }
                    },
                    { backgroundColor: config.buttonColor }
                )
            );
        }

        Object.assign(registrationLabel.style, {
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            color: '#24292f'
        });
        const registrationInput = document.createElement('input');
        registrationInput.type = 'number';
        registrationInput.min = String(WISHLIST_CONFIG.MIN_REGISTRATION_DAYS);
        registrationInput.step = '1';
        registrationInput.value = String(registrationDays);
        registrationInput.setAttribute('aria-label', '登録からの経過日数');
        registrationInput.style.width = '70px';
        const updateRegistrationDays = (event) => {
            const days = parseRegistrationDays(registrationInput.value);
            if (days === null) {
                if (event.type === 'change') {
                    registrationInput.value = String(registrationDays);
                }
                return;
            }
            if (days === registrationDays) return;

            registrationDays = days;
            const panel = document.getElementById(
                PANEL_CONFIGS.registration.id
            );
            if (panel) {
                panel.replaceWith(buildPanel(PANEL_CONFIGS.registration));
            }
        };
        registrationInput.addEventListener('input', updateRegistrationDays);
        registrationInput.addEventListener('change', updateRegistrationDays);
        registrationLabel.append(registrationInput, '日');
        container.appendChild(registrationLabel);

        container.appendChild(
            createButton(
                '現在日時にスクロール',
                scrollToCurrentDate,
                STYLES.scrollButton
            )
        );

        const otherFunctions = document.createElement('details');
        const otherSummary = document.createElement('summary');
        otherSummary.textContent = 'その他の機能';
        otherSummary.style.cursor = 'pointer';
        otherSummary.style.color = '#24292f';
        otherFunctions.appendChild(otherSummary);

        const otherButtons = document.createElement('div');
        Object.assign(otherButtons.style, {
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            marginTop: '10px'
        });

        for (const [mode, label] of Object.entries(LINK_ACTIONS)) {
            otherButtons.appendChild(
                createButton(label, () => openLinks(mode))
            );
        }
        otherFunctions.appendChild(otherButtons);
        container.appendChild(otherFunctions);

        document.body.appendChild(container);
    };

    const openLinks = (mode) => {
        const books = getWishlistBooks();
        if (books.length === 0) {
            console.warn('対象のリンクが見つかりませんでした');
            return;
        }

        const selection = selectLinksByDate(
            books,
            mode,
            new Date(),
            WISHLIST_CONFIG.SKIP_LIST
        );
        selection.links.forEach((book) => window.open(book.href, '_blank'));

        console.log(
            `処理完了: ${selection.links.length}個のリンクを開きました, ${selection.skippedByKeyword}個をスキップしました`
        );
    };

    const scrollToCurrentDate = () => {
        const books = getWishlistBooks();
        if (books.length === 0) {
            console.warn('対象のリンクが見つかりませんでした');
            return;
        }

        const closestLink = selectScrollTarget(books, new Date())?.element;

        if (closestLink) {
            const rect = closestLink.getBoundingClientRect();
            const targetScrollY = calculateScrollPosition(
                window.pageYOffset,
                rect.top,
                window.innerHeight
            );

            window.scrollTo({
                top: targetScrollY,
                behavior: 'smooth'
            });

            const originalBackground = closestLink.style.backgroundColor;
            Object.assign(closestLink.style, STYLES.highlight);

            setTimeout(() => {
                closestLink.style.backgroundColor = originalBackground;
            }, WISHLIST_CONFIG.HIGHLIGHT_DURATION_MS);
        } else {
            console.warn('日付付きのリンクが見つかりませんでした');
        }
    };

    const buildPanel = ({ id, title, titleColor, filterFn }) => {
        const panel = document.createElement('div');
        panel.id = id;
        Object.assign(panel.style, STYLES.panel);

        const titleEl = document.createElement('h2');
        titleEl.textContent = title;
        Object.assign(titleEl.style, STYLES.panelTitle, { color: titleColor });
        panel.appendChild(titleEl);

        const list = document.createElement('ul');
        Object.assign(list.style, STYLES.panelList);

        filterFn(getWishlistBooks()).forEach((book) => {
            const li = document.createElement('li');
            Object.assign(li.style, STYLES.panelItem);
            const a = document.createElement('a');
            a.href = book.href;
            a.textContent = book.text;
            a.target = '_blank';
            Object.assign(a.style, STYLES.panelLink);
            a.addEventListener('click', (e) => {
                handlePriorityClick(e, book.element, a);
            });
            li.appendChild(a);
            list.appendChild(li);
        });

        panel.appendChild(list);
        return panel;
    };

    const handlePriorityClick = (e, link, displayLink) => {
        if (!e.shiftKey) return;
        e.preventDefault();

        const next = cyclePriority(priorityCache, link.href, link.textContent);
        priorityCache = next.cache;
        link.textContent = next.text;
        localStorage.setItem(storageKey, JSON.stringify(priorityCache));

        if (displayLink) {
            displayLink.textContent = link.textContent;
        }
    };

    const togglePanel = (button, config) => {
        const panel = document.getElementById(config.id);
        if (panel) {
            panel.remove();
            button.textContent = config.label;
            return false;
        }

        const article = document.querySelector(SELECTORS.WISHLIST_ARTICLE);
        if (!article) return false;

        article.prepend(buildPanel(config));
        button.textContent = 'パネルを閉じる';
        return true;
    };

    const setupWishlistLinks = () => {
        document.querySelectorAll(SELECTORS.WISHLIST_LINKS).forEach((link) => {
            link.target = '_blank';

            const metadata = extractRegistrationMetadata(
                link.textContent,
                link.getAttribute('title')
            );
            if (metadata.createdAt) {
                link.dataset.createdAt = metadata.createdAt;
            }
            if (metadata.removeTitle) {
                link.removeAttribute('title');
            }

            const level = priorityCache[link.href] || 0;
            const text = formatPriorityText(metadata.text, level);
            if (link.textContent !== text) {
                link.textContent = text;
            }

            link.addEventListener('click', (e) => {
                handlePriorityClick(e, link);
            });
        });
    };

    setupUI();
    setupWishlistLinks();
    console.log('🚀 Sale Wishlist Opener が初期化されました');
})();
