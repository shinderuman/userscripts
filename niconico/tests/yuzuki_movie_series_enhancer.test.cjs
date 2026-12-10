const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { basename, dirname, join, relative } = require('node:path');
const { test } = require('node:test');
const { fileURLToPath } = require('node:url');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');

const featureDir = join(__dirname, '../yuzuki_movie_series_enhancer');
const storageKey = 'yuzuki_movie_tags';
const niconicoOrigin = 'https://www.nicovideo.jp';
const headingMarkup = '<h1 class="fs_xl fw_bold">映画紹介</h1>';
const watchMarkup =
    `<div id="title">${headingMarkup}</div>` +
    '<a data-anchor-href="/series/351508">シリーズ</a>';
const wrapper = readFileSync(join(featureDir, 'wrapper.js'), 'utf8');
const requiredPaths = Array.from(
    wrapper.matchAll(/^\/\/ @require\s+(file:\/\/\S+)$/gmu),
    ([, url]) => fileURLToPath(url)
);
const wrapperRequireDir = dirname(
    requiredPaths.find((path) => basename(path) === 'main.js')
);
const browserSource = requiredPaths
    .map((path) =>
        readFileSync(
            join(featureDir, relative(wrapperRequireDir, path)),
            'utf8'
        )
    )
    .join('\n');
const pureContext = { unsafeWindow: {} };
vm.runInNewContext(
    readFileSync(join(__dirname, '../common.js'), 'utf8'),
    pureContext
);
const { getWatchVideoId } = pureContext.unsafeWindow.NiconicoCommon;

test('再生ページのパスから評価の保存先となる動画IDを取り出す', () => {
    const url = new URL('/watch/sm102?ref=sm101', niconicoOrigin);

    assert.equal(getWatchVideoId('/watch/sm101'), 'sm101');
    assert.equal(getWatchVideoId(url.pathname), 'sm102');
    assert.equal(getWatchVideoId('/watch/sm103/'), 'sm103');
});

test('再生ページ以外のパスや不正な動画IDからはIDを返さない', () => {
    const searchUrl = new URL('/search/test?ref=sm101', niconicoOrigin);

    assert.equal(getWatchVideoId(searchUrl.pathname), null);
    assert.equal(getWatchVideoId('/watch/sm101invalid'), null);
    assert.equal(getWatchVideoId('/watch/sm101/related'), null);
});

test('DOMが変わらない自動再生でもボタンが初期化され、変更は次の動画に保存される', async () => {
    const page = openWatchPage({ tags: { sm101: 0 }, markup: '' });
    page.document.body.innerHTML = watchMarkup;
    await new Promise(setImmediate);
    assert.equal(page.button().textContent, '🏷️私は大好き');
    assert.equal(page.titleRating(), ' [私は大好き]');
    page.clickRating();
    assert.equal(page.button().textContent, '🏷️私は好き');

    page.navigate('/watch/sm102?ref=sm101');
    assert.equal(page.button().textContent, '🏷️未設定');
    assert.equal(page.titleRating(), null);
    page.clickRating();
    page.clickRating();
    page.clickRating();

    assert.deepEqual(page.savedTags(), { sm101: 1, sm102: 2 });
    page.navigate('/watch/sm101');
    assert.equal(page.button().textContent, '🏷️私は好き');
});

test('遷移先の保存済み評価はタイトルの差し替え後にもボタン1個で表示される', async () => {
    const page = openWatchPage({ tags: { sm102: 2 } });
    page.navigate('/watch/sm102');
    assert.equal(page.button().textContent, '🏷️嫌いじゃないわね');

    const previousButton = page.button();
    page.document.getElementById('title').innerHTML = headingMarkup;
    await new Promise(setImmediate);

    const button = page.button();
    assert.notEqual(button, previousButton);
    assert.equal(button.textContent, '🏷️嫌いじゃないわね');
    assert.equal(page.titleRating(), ' [嫌いじゃないわね]');
    page.navigate('/watch/sm102');
    assert.equal(page.button(), button);
    assert.equal(
        page.document.querySelectorAll('.yuzuki-movie-tag-button').length,
        1
    );
});

test('動画を離れると再生ページに追加した評価ボタンとタイトルの評価が消える', () => {
    const page = openWatchPage({ tags: { sm101: 0 } });
    page.navigate('/search/test');
    assert.equal(page.button(), null);
    assert.equal(page.titleRating(), null);
});

test('初期化ログ2行は最初に評価ボタンが追加されたときだけ出る', async () => {
    const page = openWatchPage({ tags: {}, markup: '' });
    const expectedLogs = [
        '🚀 結月さん映画シリーズエンハンサーが初期化されました（動画ページ）',
        '💡 動画ページに🏷️タグ機能を追加しました'
    ];
    assert.deepEqual(page.logs, []);

    page.document.body.innerHTML = watchMarkup;
    await new Promise(setImmediate);
    assert.ok(page.button());
    assert.deepEqual(page.logs, expectedLogs);

    page.navigate('/watch/sm102');
    page.document.getElementById('title').innerHTML = headingMarkup;
    await new Promise(setImmediate);
    assert.deepEqual(page.logs, expectedLogs);
});

function openWatchPage({ tags, markup = watchMarkup }) {
    const { document } = parseHTML(`<html><body>${markup}</body></html>`);
    const { Event: DOMEvent, MutationObserver } = document.defaultView;
    const navigation = new EventTarget();
    const storage = new Map([[storageKey, JSON.stringify(tags)]]);
    const logs = [];
    const button = () => document.querySelector('.yuzuki-movie-tag-button');
    let url = new URL('/watch/sm101', niconicoOrigin);

    vm.runInNewContext(browserSource, {
        URL,
        document,
        MutationObserver,
        console: { log: (...messages) => logs.push(...messages) },
        window: {
            get location() {
                return url;
            }
        },
        unsafeWindow: { navigation },
        localStorage: {
            getItem: (key) => storage.get(key),
            setItem: (key, value) => storage.set(key, value)
        }
    });

    return {
        document,
        button,
        logs,
        navigate(path) {
            url = new URL(path, url);
            navigation.dispatchEvent(new Event('currententrychange'));
        },
        clickRating() {
            button().dispatchEvent(new DOMEvent('click', { cancelable: true }));
        },
        titleRating: () =>
            document.querySelector('.yuzuki-movie-tag-display')?.textContent ??
            null,
        savedTags: () => JSON.parse(storage.get(storageKey))
    };
}
