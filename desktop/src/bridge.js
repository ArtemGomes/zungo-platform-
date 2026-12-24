// Місток між сторінками застосунку (пульт, вікно на проєкторі) і main.js. Лише перелічені повідомлення.
const { contextBridge, ipcRenderer } = require("electron");
const SEND = ["hello", "web", "show", "shown", "output:on", "output:off", "screens:pick", "site", "dj:mirror"];
const LISTEN = ["screens", "open", "show", "shown", "page", "leave", "signin"];
contextBridge.exposeInMainWorld("app", {
  platform: process.platform,
  send: (channel, data) => { if (SEND.includes(channel)) ipcRenderer.send(channel, data); },
  on: (channel, run) => { if (LISTEN.includes(channel)) ipcRenderer.on(channel, (e, data) => run(data)); },
});
