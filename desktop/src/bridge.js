// Місток між сторінками застосунку (пульт, вікно на проєкторі) і main.js. Лише перелічені повідомлення.
const { contextBridge, ipcRenderer, webUtils } = require("electron");
const SEND = ["hello", "web", "show", "shown", "output:on", "output:off", "screens:pick", "site", "dj:mirror"];
const LISTEN = ["screens", "open", "show", "shown", "page", "leave", "signin"];
contextBridge.exposeInMainWorld("app", {
  platform: process.platform,
  send: (channel, data) => { if (SEND.includes(channel)) ipcRenderer.send(channel, data); },
  snap: (rect) => ipcRenderer.invoke("snap", rect), // знімок частини пульта
  heic: (file) => ipcRenderer.invoke("heic", webUtils.getPathForFile(file)), // фото з iPhone → JPEG
  on: (channel, run) => { if (LISTEN.includes(channel)) ipcRenderer.on(channel, (e, data) => run(data)); },
});
