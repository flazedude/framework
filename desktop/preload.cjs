const { ipcRenderer } = require('electron')
ipcRenderer.on('show-settings', () => window.dispatchEvent(new Event('framework-settings')))
