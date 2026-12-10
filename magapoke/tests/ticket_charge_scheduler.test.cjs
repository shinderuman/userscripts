const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { basename, dirname, relative, resolve } = require('node:path');
const { test } = require('node:test');
const { fileURLToPath } = require('node:url');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');

const read = (path) => readFileSync(resolve(__dirname, '../..', path), 'utf8');
const configSource = read('config.js.example');
const wrapper = read('magapoke/ticket_charge_scheduler/wrapper.js');
const requiredPaths = Array.from(
    wrapper.matchAll(/^\/\/ @require\s+(file:\/\/\S+)$/gmu),
    ([, url]) => fileURLToPath(url)
);
const configPath = requiredPaths.find((path) => basename(path) === 'config.js');
const requiredSources = requiredPaths.map((path) =>
    path === configPath ? null : read(relative(dirname(configPath), path))
);
const schedule = 'chat.scheduleMessage';
const list = 'chat.scheduledMessages.list';
const start = Date.parse('2026-12-10T15:00:00+09:00') / 1000;
const witch = 'https://pocket.shonenmagazine.com/title/02363/episode/389609';
const student = 'https://pocket.shonenmagazine.com/title/01768/episode/444713';

function mockBrowser(handle) {
    const requests = [];
    const scheduled = [];
    const locks = new Map();
    const timers = new Map();
    let time = start;
    let nextTimer = 0;

    const respond =
        handle ??
        (({ method, body, ok }) => {
            if (method === list) {
                ok({
                    scheduled_messages: scheduled.filter(
                        (entry) =>
                            entry.channel_id === body.channel &&
                            entry.post_at > time
                    )
                });
                return;
            }
            const id = `Q${scheduled.length + 1}`;
            scheduled.push({
                id,
                channel_id: body.channel,
                post_at: body.post_at,
                text: body.text
            });
            ok({ scheduled_message_id: id });
        });

    function open(url = witch, initialText, config = configSource) {
        const { document } = parseHTML('<html><body></body></html>');
        const logs = [];
        let observe;
        function render(text, title = '世界最強の魔女、始めました') {
            document.body.replaceChildren();
            if (title) {
                const heading = document.createElement('h1');
                heading.className = 'p-episode__comic-ttl';
                heading.textContent = title;
                document.body.append(heading);
            }
            if (text !== undefined) {
                const info = document.createElement('div');
                info.className = 'p-episode__info';
                const infoItem = document.createElement('div');
                infoItem.className = 'p-episode__info-item';
                const meter = document.createElement('div');
                meter.className = 'p-episode__charge-meter';
                const element = document.createElement('span');
                element.className = 'p-episode__charge-txt';
                element.textContent = text;
                meter.append(element);
                const help = document.createElement('button');
                help.className = 'p-episode__help';
                infoItem.append(meter, help);
                info.append(infoItem);
                document.body.append(info);
            }
            observe?.();
        }
        render(initialText);

        const unsafeWindow = {};
        vm.runInNewContext(
            requiredSources.map((source) => source ?? config).join('\n'),
            {
                Date: class extends Date {
                    static now() {
                        return time * 1000;
                    }
                },
                document,
                location: new URL(url),
                URL,
                unsafeWindow,
                navigator: {
                    locks: {
                        request(key, callback) {
                            const next = (
                                locks.get(key) || Promise.resolve()
                            ).then(callback);
                            locks.set(
                                key,
                                next.catch(() => {})
                            );
                            return next;
                        }
                    }
                },
                MutationObserver: class {
                    constructor(callback) {
                        observe = callback;
                    }
                    observe() {}
                },
                setTimeout(callback, delay) {
                    timers.set(++nextTimer, {
                        callback,
                        at: time + delay / 1000
                    });
                    return nextTimer;
                },
                clearTimeout: (id) => timers.delete(id),
                console: {
                    log: (message) => logs.push(message),
                    warn() {},
                    error(message, error) {
                        assert.fail(`${message} ${error}`);
                    }
                },
                GM_xmlhttpRequest(options) {
                    const request = {
                        method: new URL(options.url).pathname.split('/').pop(),
                        body: JSON.parse(options.data),
                        authorization: options.headers.Authorization
                    };
                    requests.push(request);
                    respond({
                        ...request,
                        ok: (data) =>
                            options.onload({
                                status: 200,
                                responseText: JSON.stringify({
                                    ok: true,
                                    ...data
                                })
                            }),
                        timeout: options.ontimeout,
                        error: (status) =>
                            options.onload({ status, responseText: '' })
                    });
                }
            }
        );
        assert.equal(unsafeWindow.GlobalConfig, undefined);
        return { document, render, logs };
    }

    async function flush() {
        await new Promise((done) => setImmediate(done));
    }

    async function advance(seconds) {
        time += seconds;
        for (const [id, timer] of timers) {
            if (timer.at <= time) {
                timers.delete(id);
                timer.callback();
            }
        }
        await flush();
    }

    return { open, requests, advance, flush, scheduled };
}

test('描画を待ち、読み取った時刻に残り時間を加えて予約する', async () => {
    const browser = mockBrowser();
    const tab = browser.open();
    await browser.advance(30);
    tab.render('チケット回復まで');
    await browser.flush();
    assert.equal(browser.requests.length, 0);

    tab.render(' あと２２時間５８分 ', '');
    await browser.flush();
    assert.equal(browser.requests.length, 0);

    tab.render(' あと２２時間５８分 ');
    await browser.flush();
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, schedule]
    );
    const { body, authorization } = browser.requests[1];
    assert.equal(body.post_at, Date.parse('2026-12-11T13:58:30+09:00') / 1000);
    assert.equal(body.channel, 'C0987654321');
    assert.equal(authorization, 'Bearer xoxb-your-slack-bot-token-here');
    assert.match(body.text, /世界最強の魔女、始めました/u);
    assert.ok(body.text.includes(witch));
    const badge = tab.document.querySelector(
        '.p-episode__help + .magapoke-slack-reservation'
    );
    assert.equal(badge?.textContent, 'Slack予約済み');
    assert.match(badge.title, /送信先 C0987654321/u);
    assert.deepEqual(tab.logs, [
        '🚀 Magapoke Ticket Charge Scheduler が読み込まれました'
    ]);
});

test('別エピソードで同じ分に作られたSlack予約を再利用する', async () => {
    const browser = mockBrowser();
    browser.scheduled.push({
        id: 'Qnormal',
        channel_id: 'C0987654321',
        post_at: start + 12 * 3600 + 31,
        text: `マガポケの作品チケットが回復しました\n作品名\n<${witch.replace('389609', '386996')}>`
    });
    const tab = browser.open(witch, 'あと12時間');
    await browser.flush();

    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list]
    );
    assert.equal(browser.scheduled.length, 1);
    assert.equal(
        tab.document.querySelector('.magapoke-slack-reservation')?.textContent,
        'Slack予約済み'
    );
});

test('Slackの既存予約は再送せずに表示し、再描画と配信時刻に追従する', async () => {
    const browser = mockBrowser();
    browser.scheduled.push({
        id: 'Qexisting',
        channel_id: 'C0987654321',
        post_at: start + 180,
        text: `マガポケの作品チケットが回復しました\n作品名\n<${witch}>`
    });

    const badge = ({ document }) =>
        document.querySelector(
            '.p-episode__help + .magapoke-slack-reservation'
        );
    const tab = browser.open(witch, 'あと3分');
    await browser.flush();
    assert.equal(badge(tab)?.textContent, 'Slack予約済み');
    tab.render('あと3分');
    assert.equal(badge(tab)?.textContent, 'Slack予約済み');

    await browser.advance(60);
    tab.render();
    assert.equal(badge(tab), null);
    tab.render('あと2分');
    assert.equal(badge(tab)?.textContent, 'Slack予約済み');
    const reloaded = browser.open(witch, 'あと2分');
    await browser.flush();
    assert.equal(badge(reloaded)?.textContent, 'Slack予約済み');
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, list]
    );

    await browser.advance(120);
    assert.equal(badge(tab), null);
    assert.equal(badge(reloaded), null);
});

test('「？」の右の予約済みボタンはSlackの予約一覧をページ内に表示する', async () => {
    const postAt = start + 180;
    const browser = mockBrowser(({ ok }) =>
        ok({
            scheduled_messages: [
                {
                    id: 'Qexisting',
                    channel_id: 'C0987654321',
                    post_at: postAt,
                    text: `マガポケの作品チケットが回復しました\nSlack側の予約 &amp; 続編\n<${witch}>`
                }
            ]
        })
    );
    const tab = browser.open(witch, 'あと3分');
    await browser.flush();
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list]
    );

    const createElement = tab.document.createElement.bind(tab.document);
    tab.document.createElement = (tagName) => {
        const element = createElement(tagName);
        if (tagName === 'dialog') {
            element.showModal = () => {
                element.open = true;
            };
            element.close = () => {
                element.open = false;
                element.dispatchEvent(
                    new tab.document.defaultView.Event('close')
                );
            };
        }
        return element;
    };
    tab.document
        .querySelector('.p-episode__help + button.magapoke-slack-reservation')
        .click();
    await browser.flush();
    assert.deepEqual(
        browser.requests.map(({ method, body }) => [method, body.channel]),
        [
            [list, 'C0987654321'],
            [list, 'C0987654321']
        ]
    );
    const dialog = tab.document.querySelector('dialog');
    assert.equal(dialog.open, true);
    assert.equal(dialog.getAttribute('closedby'), 'any');
    assert.match(
        dialog.querySelector('li').textContent,
        /15:03:00（日本時間）/u
    );
    assert.equal(dialog.querySelector('a').textContent, 'Slack側の予約 & 続編');
    assert.equal(dialog.querySelector('a').getAttribute('href'), witch);
    dialog.querySelector('button').click();
    assert.equal(tab.document.querySelector('dialog'), null);
});

test('進行中のチャージを予約し、別エピソード・別タブ・丸めの差を同一作品として扱う', async () => {
    const browser = mockBrowser();
    const tab = browser.open(witch, 'あと13時間01分');
    browser.open(witch.replace('389609', '386996'), 'あと13時間01分');
    await browser.flush();
    await browser.advance(20);
    browser.open(witch, 'あと13時間00分');
    tab.render();
    tab.render('あと13時間01分');
    await browser.flush();
    const scheduledRequests = browser.requests.filter(
        ({ method }) => method === schedule
    );
    assert.equal(scheduledRequests.length, 1);
    assert.equal(scheduledRequests[0].body.post_at, start + 13 * 3600 + 60);
});

test('コミック用の送信先が未設定ならKindle用のチャンネルには予約しない', async () => {
    const browser = mockBrowser();
    browser.open(
        witch,
        'あと1時間',
        configSource + '\ndelete userscriptsConfig.slack.comicChannelId;'
    );
    await browser.flush();
    assert.deepEqual(browser.requests, []);
});

test('設定への追加なしで作品名と開いた話のリンクを予約に使う', async () => {
    const browser = mockBrowser();
    const episode =
        'https://pocket.shonenmagazine.com/title/99999/episode/101010';
    const tab = browser.open(`${episode}?ref=test#chapter`);
    tab.render('あと5時間', '新しく開いた作品 & 続編');
    await browser.flush();
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, schedule]
    );
    assert.match(browser.requests[1].body.text, /新しく開いた作品 &amp; 続編/u);
    assert.ok(browser.requests[1].body.text.includes(`<${episode}>`));
});

test('エピソード以外と残り0分は予約せず、別作品と回復後の次のチャージを予約する', async () => {
    const browser = mockBrowser();
    browser.open(witch.replace('/episode/389609', ''), 'あと10時間');
    browser.open(witch, 'あと0分');
    browser.open(witch, 'あと3分');
    browser.open(student, 'あと20時間18分');
    await browser.flush();
    assert.equal(browser.scheduled.length, 2);
    assert.ok(browser.scheduled[1].text.includes(student));

    await browser.advance(181);
    browser.open(witch, 'あと22時間59分');
    await browser.flush();
    assert.equal(browser.scheduled.length, 3);
    assert.equal(
        browser.scheduled[2].post_at,
        start + 181 + (22 * 60 + 59) * 60
    );
});

test('タイムアウト後にページを開き直すと同じトークンで次ページまで照合し、既存予約を使う', async () => {
    let saved;
    const browser = mockBrowser(({ method, body, ok, timeout }) => {
        if (method === schedule) {
            saved = {
                id: 'Qexisting',
                post_at: body.post_at,
                text: body.text,
                channel_id: body.channel
            };
            timeout();
        } else if (!saved) {
            ok({ scheduled_messages: [] });
        } else if (!body.cursor) {
            ok({
                scheduled_messages: [],
                response_metadata: { next_cursor: 'page-2' }
            });
        } else {
            ok({ scheduled_messages: [saved] });
        }
    });
    const tab = browser.open(witch, 'あと10時間');
    await browser.flush();
    const badge = ({ document }) =>
        document.querySelector(
            '.p-episode__help + .magapoke-slack-reservation'
        );
    assert.equal(badge(tab), null);
    await browser.advance(60);
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, schedule]
    );

    const reloaded = browser.open(witch, 'あと9時間59分');
    await browser.flush();
    assert.equal(badge(reloaded)?.textContent, 'Slack予約済み');

    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, schedule, list, list]
    );
    assert.equal(
        new Set(browser.requests.map(({ authorization }) => authorization))
            .size,
        1
    );
    assert.equal(browser.requests[3].body.cursor, 'page-2');
    assert.equal(browser.requests[2].body.channel, saved.channel_id);
});

test('タイムアウト後の経過時間や残り時間の再描画で自動再試行しない', async () => {
    const browser = mockBrowser(({ method, ok, timeout }) => {
        if (method === list) ok({ scheduled_messages: [] });
        else timeout();
    });
    const tab = browser.open(witch, 'あと1時間');
    await browser.flush();
    await browser.advance(20);
    tab.render('あと59分');
    await browser.flush();
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, schedule]
    );
    await browser.advance(40);
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, schedule]
    );
});

test('予約一覧の取得に失敗した場合は新規予約しない', async () => {
    const browser = mockBrowser(({ error }) => error(503));
    browser.open(witch, 'あと1時間');
    await browser.flush();
    await browser.advance(60);
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list]
    );
});

test('Slackから認証エラーや権限不足が返った場合は再試行しない', async () => {
    const unauthorized = mockBrowser(({ error }) => error(401));
    const missingScope = mockBrowser(({ method, ok }) => {
        if (method === list) ok({ scheduled_messages: [] });
        else ok({ ok: false, error: 'missing_scope' });
    });

    for (const browser of [unauthorized, missingScope]) {
        const tab = browser.open(witch, 'あと1時間');
        await browser.flush();
        await browser.advance(60);
        tab.render('あと59分');
        await browser.flush();
        assert.equal(
            tab.document.querySelector('.magapoke-slack-reservation'),
            null
        );
    }

    assert.deepEqual(
        unauthorized.requests.map(({ method }) => method),
        [list]
    );
    assert.deepEqual(
        missingScope.requests.map(({ method }) => method),
        [list, schedule]
    );
});

test('Slackの予約一覧が同じページを指し続ける場合は新規予約しない', async () => {
    let pages = 0;
    const browser = mockBrowser(({ method, ok }) => {
        if (method === list) {
            ok({
                scheduled_messages: [],
                response_metadata: { next_cursor: ++pages < 3 ? 'page-2' : '' }
            });
        } else {
            ok({ scheduled_message_id: 'Qunexpected' });
        }
    });
    browser.open(witch, 'あと1時間');
    await browser.flush();

    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, list]
    );
});

test('元の予約時刻を過ぎた不明な予約は、丸めで残りが表示されても再送しない', async () => {
    const browser = mockBrowser(({ method, ok, timeout }) => {
        if (method === list) ok({ scheduled_messages: [] });
        else timeout();
    });
    const tab = browser.open(witch, 'あと3分');
    await browser.flush();
    await browser.advance(181);
    tab.render('あと1分');
    await browser.flush();
    assert.deepEqual(
        browser.requests.map(({ method }) => method),
        [list, schedule]
    );
});
