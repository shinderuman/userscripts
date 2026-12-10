(function () {
    'use strict';

    const { getWatchVideoId } = unsafeWindow.NiconicoCommon;

    const GOOGLE_SEARCH_BASE_URL = 'https://www.google.com/search?q=';

    const STORAGE_KEY = 'yuzuki_movie_tags';
    const SERIES_PATH = '/series/351508';
    const ANCHOR_HREF_ATTRIBUTE = 'data-anchor-href';

    const TAG_COLORS = [
        {
            name: '私は大好き',
            backgroundColor: '#ff6b6b',
            borderColor: '#ff5252',
            color: '#fff'
        },
        {
            name: '私は好き',
            backgroundColor: '#ffa726',
            borderColor: '#ff9800',
            color: '#fff'
        },
        {
            name: '嫌いじゃないわね',
            backgroundColor: '#66bb6a',
            borderColor: '#4caf50',
            color: '#fff'
        },
        {
            name: '嫌いじゃないわね以下',
            backgroundColor: '#42a5f5',
            borderColor: '#2196f3',
            color: '#fff'
        },
        {
            name: 'その他',
            backgroundColor: '#ab47bc',
            borderColor: '#9c27b0',
            color: '#fff'
        },
        {
            name: '未設定',
            backgroundColor: '#e8f4ff',
            borderColor: '#b3d9ff',
            color: '#333'
        }
    ];

    const SELECTORS = {
        H1_VIDEO_TITLE: 'h1.fs_xl.fw_bold',
        SERIES_LINK: `a[${ANCHOR_HREF_ATTRIBUTE}="${SERIES_PATH}"]`,
        SERIES_TITLE: 'h2.NC-MediaObjectTitle, .NC-MediaObjectTitle'
    };

    const CLASS_NAMES = {
        MOVIE_TAG_BUTTON: 'yuzuki-movie-tag-button',
        MOVIE_TAG_DISPLAY: 'yuzuki-movie-tag-display',
        MOVIE_SEARCH_ENHANCED: 'movieSearchEnhanced'
    };

    const getSavedTag = (videoId) => {
        try {
            const tags = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            return tags[videoId] !== undefined ? tags[videoId] : null;
        } catch (e) {
            console.warn('タグの読み取りに失敗しました:', e);
            return null;
        }
    };

    const saveTag = (videoId, tag) => {
        try {
            const tags = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            tags[videoId] = tag;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(tags));
        } catch (e) {
            console.warn('タグの保存に失敗しました:', e);
        }
    };

    const extractMovieTitle = (videoTitle) => {
        const match = videoTitle.match(/[「『](.+?)[」』]/);
        return match ? match[1].trim() : null;
    };

    const createSearchIcon = (movieTitle) => {
        const searchLink = document.createElement('a');
        searchLink.href = `${GOOGLE_SEARCH_BASE_URL}${encodeURIComponent(movieTitle + ' 配信')}`;
        searchLink.target = '_blank';
        searchLink.rel = 'noopener noreferrer';
        searchLink.textContent = '🎬';
        searchLink.title = `映画「${movieTitle}」の配信サイトを検索`;
        searchLink.className = 'yuzuki-movie-search-icon';

        searchLink.style.cssText = `
            display: inline-block;
            margin-left: 6px;
            padding: 2px 4px;
            background-color: #f8f8f8;
            border-radius: 3px;
            font-size: 11px;
            text-decoration: none;
            color: #555;
            border: 1px solid #ccc;
            cursor: pointer;
            vertical-align: top;
            line-height: 1.2;
            white-space: nowrap;
        `;

        return searchLink;
    };

    const getTagIndexByTag = (tagIndex) => {
        return typeof tagIndex === 'number' &&
            tagIndex >= 0 &&
            tagIndex < TAG_COLORS.length
            ? tagIndex
            : TAG_COLORS.length - 1; // 無効な場合は未設定のインデックス
    };

    const createStyledTagButton = (currentTag = null) => {
        const tagButton = document.createElement('button');
        const currentIndex = getTagIndexByTag(currentTag);
        const tagData = TAG_COLORS[currentIndex];

        tagButton.textContent = `🏷️${tagData.name}`;
        tagButton.title = 'クリックでタグを変更';
        tagButton.className = CLASS_NAMES.MOVIE_TAG_BUTTON;
        tagButton.dataset.tagIndex = currentIndex.toString();

        const tagColor = tagData;

        tagButton.style.cssText = `
            display: inline-block;
            margin-left: 6px;
            margin-right: 8px;
            padding: 2px 6px;
            background-color: ${tagColor.backgroundColor};
            border-radius: 3px;
            font-size: 11px;
            color: ${tagColor.color};
            border: 1px solid ${tagColor.borderColor};
            cursor: pointer;
            vertical-align: top;
            line-height: 1.2;
            white-space: nowrap;
        `;

        return tagButton;
    };

    const handleTagButtonClick = (tagButton, videoId) => {
        tagButton.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();

            const currentIndex = parseInt(tagButton.dataset.tagIndex);
            const nextIndex = (currentIndex + 1) % TAG_COLORS.length;
            const newTagData = TAG_COLORS[nextIndex];

            saveTag(videoId, nextIndex);

            tagButton.textContent = `🏷️${newTagData.name}`;
            tagButton.dataset.tagIndex = nextIndex.toString();

            tagButton.style.backgroundColor = newTagData.backgroundColor;
            tagButton.style.color = newTagData.color;
            tagButton.style.borderColor = newTagData.borderColor;
        });
    };

    const createTagButton = (videoId, currentTag = null) => {
        const tagButton = createStyledTagButton(currentTag);
        handleTagButtonClick(tagButton, videoId);
        return tagButton;
    };

    const updateVideoPageTag = (tag, h1Element) => {
        const existingTag = h1Element.querySelector(
            `.${CLASS_NAMES.MOVIE_TAG_DISPLAY}`
        );
        if (existingTag) {
            existingTag.remove();
        }

        if (
            tag !== null &&
            tag !== undefined &&
            tag !== TAG_COLORS.length - 1
        ) {
            const tagIndex = getTagIndexByTag(tag);
            const tagData = TAG_COLORS[tagIndex];
            const tagDisplay = document.createElement('span');
            tagDisplay.className = CLASS_NAMES.MOVIE_TAG_DISPLAY;
            tagDisplay.textContent = ` [${tagData.name}]`;
            tagDisplay.style.cssText = `
                color: #0066cc;
                font-weight: normal;
                font-size: 0.9em;
            `;
            h1Element.appendChild(tagDisplay);
        }
    };

    const setupVideoPage = () => {
        let pageUrl = new URL(window.location.href);
        let renderedTag = { url: null, heading: null, button: null };
        let hasLoggedInitialization = false;

        const syncTagButton = () => {
            const videoId = getWatchVideoId(pageUrl.pathname);
            const heading =
                videoId && document.querySelector(SELECTORS.SERIES_LINK)
                    ? document.querySelector(SELECTORS.H1_VIDEO_TITLE)
                    : null;

            if (
                pageUrl === renderedTag.url &&
                heading === renderedTag.heading &&
                (!heading || renderedTag.button?.nextElementSibling === heading)
            ) {
                return;
            }

            renderedTag.button?.remove();
            if (renderedTag.heading && renderedTag.heading !== heading) {
                updateVideoPageTag(null, renderedTag.heading);
            }

            renderedTag = { url: pageUrl, heading, button: null };
            if (!heading) return;

            const savedTag = getSavedTag(videoId);
            updateVideoPageTag(savedTag, heading);
            renderedTag.button = createTagButton(videoId, savedTag);
            heading.before(renderedTag.button);

            if (!hasLoggedInitialization) {
                hasLoggedInitialization = true;
                console.log(
                    '🚀 結月さん映画シリーズエンハンサーが初期化されました（動画ページ）'
                );
                console.log('💡 動画ページに🏷️タグ機能を追加しました');
            }
        };

        unsafeWindow.navigation.addEventListener('currententrychange', () => {
            if (pageUrl.href === window.location.href) return;
            pageUrl = new URL(window.location.href);
            syncTagButton();
        });

        const observer = new MutationObserver(syncTagButton);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributeFilter: [ANCHOR_HREF_ATTRIBUTE]
        });

        syncTagButton();
    };

    const addSearchIcons = () => {
        const titleElements = document.querySelectorAll(SELECTORS.SERIES_TITLE);

        titleElements.forEach((titleElement) => {
            if (titleElement.dataset[CLASS_NAMES.MOVIE_SEARCH_ENHANCED]) return;

            const videoTitle = titleElement.textContent.trim();

            const movieTitle = extractMovieTitle(videoTitle);
            if (!movieTitle) return;

            const videoLink = titleElement.closest('a');
            const videoId = videoLink
                ? videoLink.href.match(/(sm\d+)/)?.[1]
                : null;

            if (!videoId) return;

            const savedTag = getSavedTag(videoId);

            const searchIcon = createSearchIcon(movieTitle);

            const tagButton = createTagButton(videoId, savedTag);

            titleElement.appendChild(searchIcon);
            titleElement.prepend(tagButton);
            titleElement.dataset[CLASS_NAMES.MOVIE_SEARCH_ENHANCED] = 'true';
        });
    };

    const initializeYuzukiMovieSeriesEnhancer = () => {
        if (window.location.href.includes('/watch/')) {
            setupVideoPage();
        } else if (window.location.href.includes(SERIES_PATH)) {
            addSearchIcons();
            const observer = new MutationObserver(addSearchIcons);
            observer.observe(document.body, { childList: true, subtree: true });
            console.log(
                '🚀 結月さん映画シリーズエンハンサーが初期化されました（シリーズページ）'
            );
            console.log(
                '💡 「結月さん映画を鑑賞する」シリーズに🎬アイコンで配信サイト検索機能と🏷️タグ機能を追加しました'
            );
        }
    };

    initializeYuzukiMovieSeriesEnhancer();
})();
