// ==UserScript==
// @name         BiliPulse · B站全能助手（多账号秒切/倍速/下载/毛玻璃）
// @name:en      BiliPulse · Bilibili Suite (Multi-Account / Speed / Download / Glass)
// @namespace    https://github.com/Daynight2U/bilipulse-userscript
// @version      1.8.0
// @description  【零依赖单文件】电脑端 Bilibili(哔哩哔哩) 全能油猴脚本：多账号同时在线无感秒切（本地扫码添号永不互踢、静默/保进度切、防误退）、0.1x~16x自由倍速与UP主独立记忆、高清视频与纯音频无损下载（WBI签名+Worker后台fMP4合并+分块续传+流式直写）、5套圆角毛玻璃美化、画中画、自定义快捷键冲突检测、首页/搜索关键词与UP主屏蔽、字幕搜索与听视频。
// @description:en Zero-dependency Bilibili desktop userscript: seamless multi-account switching without logout, 0.1x-16x custom playback speed, lossless MP4/M4A/FLAC downloader with Worker fMP4 muxer & chunked Range resume, glassmorphism themes, PiP, custom hotkeys, keyword/UP filter & subtitle search.
// @author       Daynight2U
// @homepageURL  https://github.com/Daynight2U/bilipulse-userscript
// @supportURL   https://github.com/Daynight2U/bilipulse-userscript/issues
// @tag          bilibili
// @tag          B站
// @tag          多账号切换
// @tag          自定义倍速
// @tag          视频下载
// @tag          音频下载
// @tag          毛玻璃美化
// @match        https://www.bilibili.com/*
// @match        https://bilibili.com/*
// @match        https://*.bilibili.com/*
// @match        https://www.biligame.com/*
// @match        https://*.biligame.com/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        GM_cookie
// @grant        GM.cookie
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @connect      api.bilibili.com
// @connect      passport.bilibili.com
// @connect      bilibili.com
// @connect      *.bilibili.com
// @connect      *.bilivideo.com
// @connect      *.bilivideo.cn
// @connect      *.hdslb.com
// @connect      *.akamaized.net
// @connect      *
// @run-at       document-end
// @license      MIT
// ==/UserScript==
