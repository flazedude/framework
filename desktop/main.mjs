import { app, BrowserWindow, dialog, Menu, protocol, session, shell, safeStorage, nativeTheme } from 'electron'
import { join } from 'node:path'
import { studioService } from '../scripts/cloud/service.mjs'
import { vault } from './vault.mjs'
import { appProtocol, origin } from './protocol.mjs'
import links from '../src/provider-links.json' with { type: 'json' }

const linkTargets = new Set(Object.values(links).map(url => new URL(url).href))
const start = origin + '/'
let main
let service
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'framework',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])
app.enableSandbox()
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => focus())
  app.on('before-quit', () => service?.stop())
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app
    .whenReady()
    .then(boot)
    .catch(() => {
      dialog.showErrorBox(
        'Could not start FrameWork',
        'Reopen the app from your Applications folder. If the problem continues, install a fresh copy.',
      )
      app.quit()
    })
}

function focus() {
  if (!main || main.isDestroyed()) return
  if (main.isMinimized()) main.restore()
  main.show()
  main.focus()
}
function openWindow() {
  if (main && !main.isDestroyed()) return focus()
  main = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 780,
    minHeight: 580,
    show: false,
    backgroundColor: '#101012',
    title: 'FrameWork',
    acceptFirstMouse: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      navigateOnDragDrop: false,
      spellcheck: false,
      preload: join(app.getAppPath(), 'preload.cjs'),
    },
  })
  main.webContents.setWindowOpenHandler(({ url }) => {
    if (linkTargets.has(url)) void shell.openExternal(url).catch(() => {})
    return { action: 'deny' }
  })
  main.webContents.on('will-navigate', (e, url) => {
    if (url !== start) e.preventDefault()
  })
  main.webContents.on('will-attach-webview', e => e.preventDefault())
  main.webContents.on('render-process-gone', () => service.stop())
  main.once('ready-to-show', focus)
  main.on('closed', () => {
    service.stop()
    main = null
  })
  void main.loadURL(start)
}
async function boot() {
  nativeTheme.themeSource = 'dark'
  // No HTTP listener is needed for the studio. The short-lived OAuth callback
  // is bound to loopback only while a sign-in is in progress.
  let storage
  try {
    storage = await vault(app.getPath('userData'), safeStorage)
  } catch {
    storage = {
      locked: true,
      persist: async () => {
        throw Error()
      },
    }
  }
  service = studioService({
    ...storage,
    open: async raw => {
      const url = new URL(raw)
      if (url.origin !== 'https://auth.openai.com' || url.pathname !== '/api/accounts/authorize') throw Error()
      await shell.openExternal(url.href)
    },
  })
  // The web-subscription handoff can copy prompt text. Never grant clipboard
  // reads, subframe access, or permissions to a page outside the studio.
  const allow = (wc, permission, details) =>
    permission === 'clipboard-sanitized-write' &&
    !!main &&
    wc === main.webContents &&
    details.isMainFrame &&
    details.requestingUrl === start &&
    wc.getURL() === start
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) =>
    callback(allow(wc, permission, details)),
  )
  session.defaultSession.setPermissionCheckHandler((wc, permission, _origin, details) =>
    allow(wc, permission, details),
  )
  session.defaultSession.on('will-download', (event, item) => {
    if (!item.getURL().startsWith('blob:' + origin + '/')) event.preventDefault()
    else
      item.setSaveDialogOptions({
        defaultPath: join(app.getPath('downloads'), item.getFilename()),
        nameFieldLabel: 'Save as',
      })
  })
  protocol.handle('framework', appProtocol(join(app.getAppPath(), 'dist'), service))
  const settings = () => {
    if (!main || main.isDestroyed()) openWindow()
    else focus()
    if (main.webContents.isLoadingMainFrame())
      main.webContents.once('did-finish-load', () => main?.webContents.send('show-settings'))
    else main.webContents.send('show-settings')
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'FrameWork',
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { label: 'Model Settings…', accelerator: 'CmdOrCtrl+,', click: settings },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      {
        label: 'File',
        submenu: [{ label: 'Show Studio', accelerator: 'CmdOrCtrl+0', click: openWindow }, { role: 'close' }],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom', accelerator: 'CmdOrCtrl+Alt+0' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
      {
        role: 'help',
        submenu: [
          { label: 'FrameWork on GitHub', click: () => shell.openExternal(links.repo) },
          { label: 'View Releases', click: () => shell.openExternal(links.release) },
        ],
      },
    ]),
  )
  openWindow()
  app.on('activate', openWindow)
}
