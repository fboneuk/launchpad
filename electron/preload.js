'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * The whole privileged surface, spelled out explicitly. The renderer gets no
 * Node access and cannot reach ipcRenderer directly.
 */
contextBridge.exposeInMainWorld('launchpad', {
  scan: (options) => ipcRenderer.invoke('apps:scan', options),
  icon: (appPath) => ipcRenderer.invoke('apps:icon', appPath),
  launch: (appPath) => ipcRenderer.invoke('apps:launch', appPath),
  reveal: (appPath) => ipcRenderer.invoke('apps:reveal', appPath),
  diagnoseApp: (appPath) => ipcRenderer.invoke('diagnostics:app', appPath),
  diagnoseSystem: () => ipcRenderer.invoke('diagnostics:system'),
  clearIconCache: () => ipcRenderer.invoke('icons:clear-cache'),
});
