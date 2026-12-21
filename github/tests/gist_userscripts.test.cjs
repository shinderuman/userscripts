const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { basename, dirname, join, relative } = require('node:path');
const { fileURLToPath } = require('node:url');
const { test } = require('node:test');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');

const githubDir = join(__dirname, '..');
const fixture = {
    now: new Date(2026, 11, 21, 23, 30),
    pathname: '/shinderuman/wishlist',
    storageKey: 'sale_wishlist_priority:/shinderuman/wishlist',
    origin: 'https://www.amazon.co.jp/dp/'
};

const pureContext = vm.createContext({ unsafeWindow: {} });
for (const file of [
    'gist_link_dates.js',
    'sale_wishlist_opener/wishlist_rules.js'
]) {
    const filename = join(githubDir, file);
    vm.runInContext(readFileSync(filename, 'utf8'), pureContext, { filename });
}

const {
    LINK_DATE_MODES,
    parseCalendarDate,
    formatCalendarDate,
    parseLinkDate,
    startOfDay,
    resolveBaseDate,
    selectLinksByDate
} = pureContext.unsafeWindow.GistLinkDates;
const {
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
} = pureContext.unsafeWindow.SaleWishlistRules;

const book = (id, text, priorityLevel = 0, createdAt = null) =>
    Object.freeze({
        href: fixture.origin + id,
        text,
        priorityLevel,
        createdAt
    });
const ids = (links) => Array.from(links, (link) => basename(link.href));
const plain = (value) => JSON.parse(JSON.stringify(value));

test('日付の解析と整形はブラウザーや現在時刻に依存せず、実在する暦日だけを扱う', () => {
    const leapDay = new Date(2024, 1, 29);
    assert.equal(parseCalendarDate('2024-02-29').getTime(), leapDay.getTime());
    assert.equal(formatCalendarDate(leapDay), '2024-02-29');
    for (const value of [
        '2025-02-29',
        '2026-02-31',
        '2026-13-01',
        '2026-2-1',
        ''
    ]) {
        assert.equal(parseCalendarDate(value), null, value);
    }

    const date = parseLinkDate('🌟🌟 [2026-12-21]本 (登録日: 2025-12-21)');
    assert.equal(formatCalendarDate(date), '2026-12-21');
    assert.equal(parseLinkDate('発売日なし'), null);
    assert.equal(parseLinkDate('[2026-11-31]本'), null);
    assert.equal(
        formatCalendarDate(parseLinkDate('[2026-12-21]作者')),
        '2026-12-21'
    );
});

test('基準日は日単位で扱い、入力が空または不正でも渡された現在日を使う', () => {
    const before = fixture.now.getTime();
    assert.equal(
        startOfDay(fixture.now).getTime(),
        new Date(2026, 11, 21).getTime()
    );
    assert.equal(
        formatCalendarDate(resolveBaseDate('2026-12-01', fixture.now)),
        '2026-12-01'
    );
    for (const value of ['', '2026-02-30']) {
        assert.equal(
            formatCalendarDate(resolveBaseDate(value, fixture.now)),
            '2026-12-21'
        );
    }
    assert.equal(fixture.now.getTime(), before);
});

test('Gistのリンク一括選定は基準日境界、除外語、日付の欠落、逆順を扱う', () => {
    const books = Object.freeze([
        book('future', '[2026-12-22]未来'),
        book('today', '🌟 [2026-12-21]今日'),
        book('old', '[2026-12-20]過去'),
        book('skip', '[2026-12-19]除外語'),
        book('invalid', '[2026-02-31]不正'),
        book('undated', '日付なし')
    ]);
    const cases = [
        [LINK_DATE_MODES.PAST, ['old']],
        [LINK_DATE_MODES.UPCOMING, ['today', 'future']],
        [LINK_DATE_MODES.ALL, ['old', 'today', 'future']]
    ];
    for (const [mode, expected] of cases) {
        const result = selectLinksByDate(
            books,
            mode,
            fixture.now,
            Object.freeze(['除外語'])
        );
        assert.deepEqual(ids(result.links), expected);
        assert.equal(result.skippedByKeyword, 1);
    }
    assert.deepEqual(ids(books), [
        'future',
        'today',
        'old',
        'skip',
        'invalid',
        'undated'
    ]);
    assert.deepEqual(
        ids(selectLinksByDate([], LINK_DATE_MODES.ALL, fixture.now).links),
        []
    );
});

test('優先度の保存データから有効な1〜3の値を復元し、不正なデータは除外する', () => {
    assert.equal(WISHLIST_CONFIG.PRIORITY_MAX, 3);
    assert.equal(WISHLIST_CONFIG.DEFAULT_REGISTRATION_DAYS, 180);
    assert.deepEqual(
        plain(parsePriorityCache('{"A":1,"B":3,"C":0,"D":4,"E":"2","F":1.5}')),
        { A: 1, B: 3 }
    );
    for (const value of [null, '', '{', '[]', 'true', 'null']) {
        assert.deepEqual(plain(parsePriorityCache(value)), {});
    }
});

test('優先度は元の保存データを変更せず、星1〜3個と解除を循環する', () => {
    const original = Object.freeze({ other: 2 });
    const title = '[2026-12-21]本 (登録日: 2025-12-21)';
    let state = { cache: original, text: title };
    for (const level of [1, 2, 3, 0]) {
        const previous = Object.freeze(state.cache);
        state = cyclePriority(previous, 'target', state.text);
        assert.equal(
            state.text,
            level ? `${'🌟'.repeat(level)} ${title}` : title
        );
        assert.deepEqual(
            plain(state.cache),
            level ? { other: 2, target: level } : { other: 2 }
        );
        assert.notEqual(state.cache, previous);
    }
    assert.deepEqual(original, { other: 2 });
    assert.equal(formatPriorityText(`🌟🌟 ${title}`, 1), `🌟 ${title}`);
    assert.equal(formatPriorityText(`🌟 ${title}`, 0), title);
});

test('優先パネルは優先度で安定ソートし、モンスターコミックスパネルは元の順序を保つ', () => {
    const books = Object.freeze([
        book('one', '本 👹', 1),
        book('none', '本'),
        book('three', '本', 3),
        book('two-first', '本 👹', 2),
        book('two-second', '本', 2)
    ]);
    assert.deepEqual(ids(selectPriorityBooks(books)), [
        'three',
        'two-first',
        'two-second',
        'one'
    ]);
    assert.deepEqual(ids(selectMonsterBooks(books)), ['one', 'two-first']);
    assert.deepEqual(ids(books), [
        'one',
        'none',
        'three',
        'two-first',
        'two-second'
    ]);
    assert.deepEqual(ids(selectPriorityBooks([])), []);
    assert.deepEqual(ids(selectMonsterBooks([])), []);
});

test('登録日の解析は発売日と独立し、未登録・ゼロ日付・存在しない日付を除外する', () => {
    assert.equal(
        formatCalendarDate(parseRegistrationDate('2024-02-29')),
        '2024-02-29'
    );
    for (const value of [
        null,
        undefined,
        '',
        '0001-01-01',
        '2025-02-29',
        '2025-01-01 別の文言'
    ]) {
        assert.equal(parseRegistrationDate(value), null);
    }
});

test('登録日をリンクタイトルまたは旧形式末尾から取り出し、表示用文字列と分離する', () => {
    const text = '🌟 [2027-01-01]本 (100円)';
    assert.deepEqual(
        plain(extractRegistrationMetadata(text, 'created_at=2024-02-29')),
        {
            text,
            createdAt: '2024-02-29',
            removeTitle: true
        }
    );
    assert.deepEqual(
        plain(
            extractRegistrationMetadata(`${text} (登録日: 2024-02-29)`, null)
        ),
        {
            text,
            createdAt: '2024-02-29',
            removeTitle: false
        }
    );
    assert.deepEqual(
        plain(
            extractRegistrationMetadata(
                `${text} (登録日: 2025-01-01)`,
                'created_at=2024-02-29'
            )
        ),
        {
            text,
            createdAt: '2024-02-29',
            removeTitle: true
        }
    );
    for (const title of [
        'created_at=0001-01-01',
        'created_at=2025-02-29',
        'created_at=invalid'
    ]) {
        assert.deepEqual(plain(extractRegistrationMetadata(text, title)), {
            text,
            createdAt: null,
            removeTitle: true
        });
    }
    assert.deepEqual(
        plain(extractRegistrationMetadata(text, '通常のリンクタイトル')),
        {
            text,
            createdAt: null,
            removeTitle: false
        }
    );
});

test('登録日数は正の整数だけを受け付け、180日ちょうどを含め登録日の降順に選定する', () => {
    for (const value of ['180', 180, '365', '1']) {
        assert.equal(parseRegistrationDays(value), Number(value));
    }
    for (const value of [
        '',
        '0',
        -1,
        '1.5',
        'abc',
        Infinity,
        Number.MAX_SAFE_INTEGER + 1
    ]) {
        assert.equal(parseRegistrationDays(value), null);
    }
    const books = Object.freeze([
        book('old', '[2027-01-01]本', 0, '2026-06-23'),
        book('boundary', '🌟 [2027-01-01]本', 2, '2026-06-24'),
        book('recent', '[2020-01-01]本', 0, '2026-06-25'),
        book('same-day', '[2027-01-01]本', 0, '2026-06-24'),
        book('legacy', '[2020-01-01]登録日なし'),
        book('visible-date', '[2020-01-01]本 (登録日: 2025-12-20)'),
        book('invalid', '[2020-01-01]本', 0, '0001-01-01'),
        book('future', '[2020-01-01]本', 0, '2026-12-22')
    ]);
    assert.deepEqual(ids(selectLongRegisteredBooks(books, 180, fixture.now)), [
        'boundary',
        'same-day',
        'old'
    ]);
    assert.deepEqual(ids(selectLongRegisteredBooks(books, 179, fixture.now)), [
        'recent',
        'boundary',
        'same-day',
        'old'
    ]);
    assert.deepEqual(ids(selectLongRegisteredBooks(books, 181, fixture.now)), [
        'old'
    ]);
    assert.deepEqual(ids(selectLongRegisteredBooks(books, 0, fixture.now)), []);
    assert.equal(fixture.now.getHours(), 23);
});

test('スクロール先は今日以前の最新発売日を選び、同日なら先頭を維持する', () => {
    const books = Object.freeze([
        book('old', '[2026-12-19]本'),
        book('future', '[2026-12-22]本'),
        book('today-first', '🌟 [2026-12-21]本'),
        book('today-second', '[2026-12-21]本'),
        book('undated', '本')
    ]);
    assert.equal(selectScrollTarget(books, fixture.now), books[2]);
    assert.equal(selectScrollTarget(books.slice(0, 2), fixture.now), books[0]);
    assert.equal(selectScrollTarget([books[1], books[4]], fixture.now), null);
    assert.equal(selectScrollTarget([], fixture.now), null);
    assert.equal(calculateScrollPosition(200, 400, 1600), 500);
});

class FixtureDate extends Date {
    constructor(...args) {
        super(...(args.length ? args : [fixture.now.getTime()]));
    }

    static now() {
        return fixture.now.getTime();
    }
}

function loadWrapper(feature, context) {
    const featureDir = join(githubDir, feature);
    const wrapper = readFileSync(join(featureDir, 'wrapper.js'), 'utf8');
    const dependencies = Array.from(
        wrapper.matchAll(/^\/\/ @require\s+(file:\/\/\S+)$/gmu),
        ([, url]) => fileURLToPath(url)
    );
    const originalFeatureDir = dirname(
        dependencies.find((file) => basename(file) === 'main.js')
    );
    for (const file of dependencies) {
        const filename = join(featureDir, relative(originalFeatureDir, file));
        vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
    }
}

function openPage(feature, markup, priorityCache = {}) {
    const { document } = parseHTML(
        `<html><body><div id="file-md-readme"><article>${markup}</article></div></body></html>`
    );
    const stored = new Map([
        [fixture.storageKey, JSON.stringify(priorityCache)]
    ]);
    const opened = [];
    const scrolls = [];
    const timers = [];
    const warnings = [];
    const logs = [];
    const context = vm.createContext({
        document,
        Date: FixtureDate,
        unsafeWindow: {},
        location: { pathname: fixture.pathname },
        localStorage: {
            getItem: (key) => stored.get(key) ?? null,
            setItem: (key, value) => stored.set(key, value)
        },
        window: {
            open: (href, target) => opened.push({ href, target }),
            scrollTo: (options) => scrolls.push(plain(options)),
            innerHeight: 1600,
            pageYOffset: 200
        },
        setTimeout: (callback, delay) => timers.push({ callback, delay }),
        console: {
            log: (message) => logs.push(message),
            warn: (message) => warnings.push(message)
        }
    });
    loadWrapper(feature, context);
    return {
        document,
        opened,
        scrolls,
        timers,
        logs,
        warnings,
        priorityCache: () => JSON.parse(stored.get(fixture.storageKey)),
        button: (label) =>
            Array.from(document.querySelectorAll('button')).find(
                (button) => button.textContent === label
            ),
        panel: (id) => document.getElementById(id),
        originalLinks: () => document.querySelectorAll('article > ul > li > a')
    };
}

const wishlistBooks = [
    book('future', '[2026-12-22]本 👹 (500円)', 0, '2026-06-23'),
    book('today', '[2026-12-21]本 (500円)', 0, '2026-06-24'),
    book('past', '[2026-12-20]本 (500円) (登録日: 2026-06-25)'),
    book('legacy', '[2026-12-19]登録日なし'),
    book('undated', '発売日なし')
];
const linkMarkup = (entry) =>
    `<a href="${entry.href}"${entry.createdAt ? ` title="created_at=${entry.createdAt}"` : ''}>${entry.text}</a>`;
const wishlistMarkup = `<ul>${wishlistBooks.map((entry) => `<li>${linkMarkup(entry)}</li>`).join('')}</ul>`;
const authorMarkup = `<markdown-accessiblity-table><table><tbody>${wishlistBooks.map((entry) => `<tr><td>作者</td><td>${linkMarkup(entry)}</td></tr>`).join('')}</tbody></table></markdown-accessiblity-table>`;
const panelIds = (page, id) => ids(page.panel(id).querySelectorAll('a'));

function inputDays(page, value) {
    const input = page.document.querySelector('input[type="number"]');
    input.value = value;
    input.dispatchEvent(new page.document.defaultView.Event('input'));
    return input;
}

function clickLink(page, link, shiftKey) {
    const event = new page.document.defaultView.Event('click', {
        cancelable: true
    });
    Object.defineProperty(event, 'shiftKey', { value: shiftKey });
    link.dispatchEvent(event);
    return event.defaultPrevented;
}

test('登録日をdata属性に移し、元リンクと各パネルで表示せずにURLと優先度を保持する', () => {
    const href = `${fixture.origin}title-book?tag=example-22&ref=wishlist`;
    const title = '[2027-01-01]本 👹 (500円)';
    const markup = `<ul><li><a href="${href.replace('&', '&amp;')}" title="created_at=2025-12-21">${title}</a></li><li><a href="${fixture.origin}legacy" title="通常のリンクタイトル">[2020-01-01]旧形式 (登録日: 2025-12-20)</a></li><li><a href="${fixture.origin}invalid" title="created_at=0001-01-01">[2027-01-01]日付不明</a></li></ul>`;
    const page = openPage('sale_wishlist_opener', markup, { [href]: 2 });
    const [original, legacy, invalid] = page.originalLinks();

    assert.equal(original.href, href);
    assert.equal(original.dataset.createdAt, '2025-12-21');
    assert.equal(original.hasAttribute('title'), false);
    assert.equal(original.textContent, `🌟🌟 ${title}`);
    assert.equal(legacy.dataset.createdAt, '2025-12-20');
    assert.equal(legacy.textContent, '[2020-01-01]旧形式');
    assert.equal(legacy.getAttribute('title'), '通常のリンクタイトル');
    assert.equal(invalid.hasAttribute('data-created-at'), false);
    assert.equal(invalid.hasAttribute('title'), false);

    page.button('長期登録パネル表示').click();
    page.button('優先パネル表示').click();
    page.button('モンスターコミックス👹表示').click();
    assert.equal(
        page.panel('registration-panel').querySelectorAll('a').length,
        2
    );
    for (const id of [
        'registration-panel',
        'priority-panel',
        'monster-panel'
    ]) {
        const link = page.panel(id).querySelector('a');
        assert.equal(link.href, href);
        assert.equal(link.textContent, `🌟🌟 ${title}`);
        assert.equal(link.hasAttribute('title'), false);
        assert.doesNotMatch(
            page.panel(id).textContent,
            /登録日:|2025-12-(?:20|21)/
        );
    }
    assert.equal(page.priorityCache()[href], 2);
});

test('Wishlistの登録日数入力、3パネル、その他の機能アコーディオンが共存する', () => {
    const page = openPage('sale_wishlist_opener', wishlistMarkup, {
        [wishlistBooks[1].href]: 2
    });
    const registrationButton = page.button('長期登録パネル表示');
    const input = page.document.querySelector('input[type="number"]');
    assert.equal(input.value, '180');
    assert.equal(input.parentElement, registrationButton.nextElementSibling);
    assert.equal(input.parentElement.textContent, '日');
    assert.equal(input.parentElement.style.display, 'none');

    registrationButton.click();
    assert.equal(input.parentElement.style.display, 'flex');
    assert.deepEqual(panelIds(page, 'registration-panel'), ['today', 'future']);
    page.button('優先パネル表示').click();
    assert.deepEqual(panelIds(page, 'priority-panel'), ['today']);
    page.button('モンスターコミックス👹表示').click();
    assert.deepEqual(panelIds(page, 'monster-panel'), ['future']);

    inputDays(page, '179');
    assert.deepEqual(panelIds(page, 'registration-panel'), [
        'past',
        'today',
        'future'
    ]);
    const updated = page.panel('registration-panel');
    input.dispatchEvent(new page.document.defaultView.Event('change'));
    assert.equal(page.panel('registration-panel'), updated);
    inputDays(page, '0');
    assert.equal(input.value, '0');
    assert.equal(page.panel('registration-panel'), updated);
    input.dispatchEvent(new page.document.defaultView.Event('change'));
    assert.equal(input.value, '179');
    assert.deepEqual(panelIds(page, 'registration-panel'), [
        'past',
        'today',
        'future'
    ]);
    registrationButton.click();
    assert.equal(page.panel('registration-panel'), null);
    assert.equal(input.parentElement.style.display, 'none');
    registrationButton.click();
    assert.equal(input.parentElement.style.display, 'flex');
    assert.equal(input.value, '179');
    inputDays(page, '181');
    assert.deepEqual(panelIds(page, 'registration-panel'), ['future']);
    assert.ok(page.panel('priority-panel'));
    assert.ok(page.panel('monster-panel'));

    const details = page.document.querySelector('details');
    assert.equal(details.hasAttribute('open'), false);
    assert.equal(details.querySelector('summary').textContent, 'その他の機能');
    assert.deepEqual(
        Array.from(
            details.querySelectorAll('button'),
            (button) => button.textContent
        ),
        ['過去のリンクを開く', '今日以降のリンクを開く', 'すべてのリンクを開く']
    );
    assert.equal(details.contains(page.button('現在日時にスクロール')), false);
});

test('モンスターコミックスパネルの開閉で操作パネルの幅が変わらない', () => {
    const page = openPage('sale_wishlist_opener', wishlistMarkup);
    const button = page.button('モンスターコミックス👹表示');
    const container = button.parentElement;
    assert.equal(container.style.width, '260px');
    assert.equal(container.style.boxSizing, 'border-box');
    assert.equal(container.style.maxWidth, 'calc(100vw - 20px)');

    for (const label of ['パネルを閉じる', 'モンスターコミックス👹表示']) {
        button.click();
        assert.equal(button.textContent, label);
        assert.equal(container.style.width, '260px');
    }
});

test('長期登録パネルとアコーディオンの開閉で操作パネルの上端が変わらない', () => {
    const page = openPage('sale_wishlist_opener', wishlistMarkup);
    const registrationButton = page.button('長期登録パネル表示');
    const container = registrationButton.parentElement;
    const details = container.querySelector('details');

    assert.equal(container.style.top, 'max(10px, calc(50% - 120px))');
    assert.equal(container.style.transform, 'none');

    for (const opened of [true, false]) {
        registrationButton.click();
        details.toggleAttribute('open', opened);
        assert.equal(Boolean(page.panel('registration-panel')), opened);
        assert.equal(container.style.top, 'max(10px, calc(50% - 120px))');
        assert.equal(container.style.transform, 'none');
    }
});

test('パネルの開閉状態は現在のDOMに従い、パネルが消えても次のクリックで表示できる', () => {
    const page = openPage('sale_wishlist_opener', wishlistMarkup);
    const button = page.button('モンスターコミックス👹表示');

    button.click();
    page.panel('monster-panel').remove();
    button.click();
    assert.deepEqual(panelIds(page, 'monster-panel'), ['future']);
    assert.equal(button.textContent, 'パネルを閉じる');

    button.click();
    page.document.querySelector('article').remove();
    button.click();
    assert.equal(page.panel('monster-panel'), null);
    assert.equal(button.textContent, 'モンスターコミックス👹表示');
});

test('Wishlistの元リンクとパネル内リンクからShift+クリックで優先度が循環し、保存される', () => {
    const page = openPage('sale_wishlist_opener', wishlistMarkup);
    const originals = Array.from(page.originalLinks());
    assert.equal(originals.length, wishlistBooks.length);
    assert.ok(originals.every((link) => link.target === '_blank'));
    const original = originals[0];
    assert.equal(clickLink(page, original, false), false);
    assert.deepEqual(page.priorityCache(), {});
    assert.equal(clickLink(page, original, true), true);
    assert.equal(page.priorityCache()[original.href], 1);
    assert.match(original.textContent, /^🌟 /u);

    const priority = page.button('優先パネル表示');
    priority.click();
    const copy = page.panel('priority-panel').querySelector('a');
    assert.equal(copy.target, '_blank');
    for (const level of [2, 3, 0]) {
        assert.equal(clickLink(page, copy, true), true);
        assert.equal(page.priorityCache()[original.href] ?? 0, level);
        assert.equal(copy.textContent, original.textContent);
    }
    assert.equal(original.textContent, wishlistBooks[0].text);
    priority.click();
    priority.click();
    assert.deepEqual(panelIds(page, 'priority-panel'), []);
});

test('Wishlistの一括ボタンとスクロールは優先度付きリンクも発売日で処理する', () => {
    const page = openPage('sale_wishlist_opener', wishlistMarkup, {
        [wishlistBooks[1].href]: 2
    });
    page.button('過去のリンクを開く').click();
    assert.deepEqual(ids(page.opened), ['legacy', 'past']);
    page.opened.length = 0;
    page.button('今日以降のリンクを開く').click();
    assert.deepEqual(ids(page.opened), ['today', 'future']);
    page.opened.length = 0;
    page.button('すべてのリンクを開く').click();
    assert.deepEqual(ids(page.opened), ['legacy', 'past', 'today', 'future']);
    assert.ok(page.opened.every((entry) => entry.target === '_blank'));

    const today = page.originalLinks()[1];
    today.style.backgroundColor = 'transparent';
    today.getBoundingClientRect = () => ({ top: 400 });
    page.button('現在日時にスクロール').click();
    assert.deepEqual(page.scrolls, [{ top: 500, behavior: 'smooth' }]);
    assert.equal(today.style.backgroundColor, '#ffffcc');
    assert.equal(page.timers[0].delay, 2000);
    page.timers[0].callback();
    assert.equal(today.style.backgroundColor, 'transparent');
});

test('新刊チェッカーは基準日の変更と空欄を反映し、日付なしを除いて逆順で開く', () => {
    const page = openPage('new_release_checker', authorMarkup);
    const input = page.document.querySelector('input[type="date"]');
    assert.equal(input.value, '2026-12-21');
    page.button('過去のリンクを開く').click();
    assert.deepEqual(ids(page.opened), ['legacy', 'past']);
    assert.match(page.logs.at(-1), /2個のリンクを開きました, 3個をスキップ/);

    page.opened.length = 0;
    input.value = '2026-12-20';
    page.button('基準日以降のリンクを開く').click();
    assert.deepEqual(ids(page.opened), ['past', 'today', 'future']);

    page.opened.length = 0;
    input.value = '';
    page.button('基準日以降のリンクを開く').click();
    assert.deepEqual(ids(page.opened), ['today', 'future']);

    page.opened.length = 0;
    page.button('すべてのリンクを開く').click();
    assert.deepEqual(ids(page.opened), ['legacy', 'past', 'today', 'future']);
    assert.match(page.logs.at(-1), /4個のリンクを開きました, 1個をスキップ/);
});

test('両Gistで対象リンクが空のときはタブ操作やスクロールをせず警告する', () => {
    for (const feature of ['sale_wishlist_opener', 'new_release_checker']) {
        const page = openPage(feature, '');
        page.button('すべてのリンクを開く').click();
        assert.deepEqual(page.opened, []);
        assert.match(page.warnings.at(-1), /対象のリンクが見つかりません/);
        if (feature === 'sale_wishlist_opener') {
            page.button('現在日時にスクロール').click();
            assert.deepEqual(page.scrolls, []);
        }
    }
});
