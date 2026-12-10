const TicketChargeSlack = (() => {
    'use strict';

    const { findScheduledReservation } = TicketChargeReservation;

    const CONFIG = {
        REQUEST_TIMEOUT_MS: 15000,
        SCHEDULED_MESSAGES_PAGE_SIZE: 100
    };

    const ensureScheduledCharge = async (token, pending) => {
        const { postAt, channel } = pending;
        const postAtMs = postAt * 1000;
        if (Date.now() >= postAtMs) return null;

        const confirmed = await findScheduledCharge(token, pending);
        if (confirmed) return confirmed;
        if (Date.now() >= postAtMs) return null;

        await scheduleMessage(token, pending);
        return { postAt, channel };
    };

    const findScheduledCharge = async (token, pending) => {
        for await (const messages of scheduledMessagePages(
            token,
            pending.channel
        )) {
            const match = findScheduledReservation(messages, pending);
            if (match) {
                if (!match.id) {
                    throw new Error(
                        'Slackの予約一覧に予約IDが含まれていません'
                    );
                }
                return {
                    postAt: Number(match.post_at),
                    channel: match.channel_id
                };
            }
        }
        return null;
    };

    const scheduleMessage = async (token, { channel, postAt, text }) => {
        const result = await requestSlack(token, 'chat.scheduleMessage', {
            channel,
            post_at: postAt,
            text,
            unfurl_links: false,
            unfurl_media: false
        });
        if (!result.scheduled_message_id) {
            throw new Error('Slackの予約IDが応答に含まれていません');
        }
    };

    const listScheduledMessages = async (token, channel) => {
        const messages = [];
        for await (const page of scheduledMessagePages(token, channel)) {
            messages.push(...page);
        }
        return messages;
    };

    async function* scheduledMessagePages(token, channel) {
        const seenCursors = new Set();
        let cursor;
        do {
            const result = await requestSlack(
                token,
                'chat.scheduledMessages.list',
                {
                    channel,
                    limit: CONFIG.SCHEDULED_MESSAGES_PAGE_SIZE,
                    cursor
                }
            );
            if (!Array.isArray(result.scheduled_messages)) {
                throw new Error('Slackの応答に予約一覧が含まれていません');
            }
            yield result.scheduled_messages;
            cursor = result.response_metadata?.next_cursor;
            if (cursor && seenCursors.has(cursor)) {
                throw new Error('Slackの予約一覧が同じページを指しています');
            }
            seenCursors.add(cursor);
        } while (cursor);
    }

    const requestSlack = (token, method, body) =>
        new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'POST',
                url: `https://slack.com/api/${method}`,
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                data: JSON.stringify(body),
                timeout: CONFIG.REQUEST_TIMEOUT_MS,
                onload: ({ status, responseText }) => {
                    try {
                        if (status < 200 || status >= 300)
                            throw new Error(`${method} HTTP ${status}`);
                        const result = JSON.parse(responseText);
                        if (result.ok !== true)
                            throw new Error(`${method}: ${result.error}`);
                        resolve(result);
                    } catch (error) {
                        reject(error);
                    }
                },
                onerror: () => reject(new Error(`${method}: 通信エラー`)),
                ontimeout: () => reject(new Error(`${method}: タイムアウト`)),
                onabort: () =>
                    reject(new Error(`${method}: 通信が中断されました`))
            });
        });

    return {
        ensureScheduledCharge,
        listScheduledMessages
    };
})();
