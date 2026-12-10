const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ URL });
const { getTitleId, parseRemainingSeconds } = vm.runInContext(
    readFileSync(join(__dirname, '../common.js'), 'utf8') + '\nMagapokeCommon',
    context
);
const {
    calculatePostAt,
    formatRecoveryMessage,
    formatReservationBadgeTitle,
    findScheduledReservation,
    formatReservationRows
} = vm.runInContext(
    readFileSync(
        join(__dirname, '../ticket_charge_scheduler/reservation.js'),
        'utf8'
    ) + '\nTicketChargeReservation',
    context
);

test('エピソードURLから作品IDを取り出し、作品トップと別ドメインを除く', () => {
    const origin = 'https://pocket.shonenmagazine.com';
    assert.equal(
        getTitleId(new URL(`${origin}/title/02363/episode/389609?ref=top`)),
        '02363'
    );
    assert.equal(
        getTitleId(new URL(`${origin}/title/02363/episode/444713/`)),
        '02363'
    );
    assert.equal(getTitleId(new URL(`${origin}/title/02363`)), null);
    assert.equal(
        getTitleId(new URL('https://example.com/title/02363/episode/389609')),
        null
    );
});

test('残り時間は時間と分を秒に換算し、未描画や不正な表示を区別する', () => {
    const cases = [
        ['あと22時間58分', 82680],
        [' あと２２時間 ５８分 ', 82680],
        ['あと1時間', 3600],
        ['あと45分', 2700],
        ['あと0分', 0],
        ['あと1時間60分', null],
        ['チャージ済み', null],
        ['あと', null],
        ['', null]
    ];
    for (const [display, expected] of cases) {
        assert.equal(
            parseRemainingSeconds(display),
            expected,
            JSON.stringify(display)
        );
    }
});

test('読んだ時刻に残り時間を足し、SlackのUnix秒に変換する', () => {
    const observedAt = Date.parse('2026-12-10T15:00:30.999+09:00');
    assert.equal(
        calculatePostAt(82680, observedAt),
        Date.parse('2026-12-11T13:58:30+09:00') / 1000
    );
    assert.equal(calculatePostAt(0, observedAt), null);
    assert.equal(calculatePostAt(null, observedAt), null);
});

test('バッジには日本時間の配信日時と送信先を表示する', () => {
    const postAt = Date.parse('2026-12-11T04:58:30Z') / 1000;
    const date = '2026/12/11 13:58:30（日本時間）';
    assert.equal(
        formatReservationBadgeTitle(postAt, 'C1'),
        `${date} にSlack配信予定（送信先 C1）\nクリックで予約一覧を表示`
    );
});

test('Slack用にエスケープした作品名を一覧表示用に一度だけ戻す', () => {
    const url = new URL(
        'https://pocket.shonenmagazine.com/title/02363/episode/389609'
    );
    const title = '作品A & <続編> &amp;';
    const text = formatRecoveryMessage(title, url);
    assert.match(text, /作品A &amp; &lt;続編&gt; &amp;amp;/u);
    const [row] = formatReservationRows([{ post_at: 1, text }]);
    assert.equal(row.title, title);
    assert.equal(row.url, url.href);
    const [invalid] = formatReservationRows([
        { post_at: 1, text: text.replace(url.hostname, 'example.com') }
    ]);
    assert.equal(invalid.url, null);
});

test('Slackの予約一覧で作品と回復予定の分を照合する', () => {
    const pending = { channel: 'C1', postAt: 2007, titleId: '02363' };
    const matching = {
        channel_id: 'C1',
        post_at: '2031',
        text: 'マガポケの作品チケットが回復しました\n作品A\n<https://pocket.shonenmagazine.com/title/02363/episode/456>'
    };
    const otherReservations = [
        { ...matching, channel_id: 'C2' },
        { ...matching, post_at: 2160 },
        { ...matching, text: matching.text.replace('/02363/', '/02364/') },
        { ...matching, text: '別のメッセージ' }
    ];
    assert.equal(
        findScheduledReservation(otherReservations, pending),
        undefined
    );
    assert.equal(
        findScheduledReservation([...otherReservations, matching], pending),
        matching
    );
    const twoMinutesLater = { ...matching, post_at: 2159 };
    assert.equal(
        findScheduledReservation([twoMinutesLater], pending),
        twoMinutesLater
    );
});

test('予約一覧を元の配列を変えずに並べ替え、日時・作品名・作品URLを表示用に整える', () => {
    const url = 'https://pocket.shonenmagazine.com/title/02363/episode/389609';
    const messages = Object.freeze([
        {
            post_at: Date.parse('2026-12-10T08:05:00Z') / 1000,
            text: `マガポケの作品チケットが回復しました\n作品A\n<${url}>`
        },
        {
            post_at: Date.parse('2026-12-10T08:00:00Z') / 1000,
            text: '別の通知\n<https://example.com/>'
        }
    ]);
    const rows = Array.from(formatReservationRows(messages), (row) => ({
        ...row
    }));
    assert.deepEqual(rows, [
        {
            date: '2026/12/10 17:00:00（日本時間）',
            title: messages[1].text,
            url: null
        },
        {
            date: '2026/12/10 17:05:00（日本時間）',
            title: '作品A',
            url
        }
    ]);
});
