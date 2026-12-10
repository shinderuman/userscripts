// ==UserScript==
// @name         Magapoke Ticket Charge Scheduler
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  マガポケの作品チケット回復時刻にSlackへの投稿を予約する
// @author       shinderuman
// @match        https://pocket.shonenmagazine.com/title/*/episode/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=shonenmagazine.com
// @require      file:///Users/shinderuman/src/userscripts/config.js
// @require      file:///Users/shinderuman/src/userscripts/magapoke/common.js
// @require      file:///Users/shinderuman/src/userscripts/magapoke/ticket_charge_scheduler/reservation.js
// @require      file:///Users/shinderuman/src/userscripts/magapoke/ticket_charge_scheduler/slack.js
// @require      file:///Users/shinderuman/src/userscripts/magapoke/ticket_charge_scheduler/main.js
// @grant        GM_xmlhttpRequest
// @connect      slack.com
// @sandbox      DOM
// @run-at       document-idle
// @noframes
// ==/UserScript==
