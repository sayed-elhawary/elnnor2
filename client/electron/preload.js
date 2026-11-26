const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("electron", {
  isElectron: true,
  platform: process.platform,
  version: process.versions.electron,
  node: process.versions.node,
});