const { app, BrowserWindow, ipcMain, screen } = require('electron');

// Снижаем потребление RAM и убираем артефакты альфа-канала на других мониторах
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=128');
app.commandLine.appendSwitch('force-color-profile', 'srgb');

// Убирает 1-кадровые пропадания прозрачного окна на Windows 7
app.disableHardwareAcceleration();

let mainWindow = null;
let topmostTimer = null;

function ensureAlwaysOnTop() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.moveTop();
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    transparent: true,
    frame: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      spellcheck: false,
      enableWebSQL: false,
      backgroundThrottling: true,
      devTools: process.env.DEBUG_CREATURES === '1'
    }
  });

  mainWindow.loadFile('src/index.html');
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  ensureAlwaysOnTop();

  mainWindow.on('show', ensureAlwaysOnTop);
  mainWindow.on('restore', ensureAlwaysOnTop);
  mainWindow.on('blur', ensureAlwaysOnTop);

  mainWindow.on('closed', () => {
    if (topmostTimer) {
      clearInterval(topmostTimer);
      topmostTimer = null;
    }
    mainWindow = null;
  });
}

ipcMain.on('set-ignore-mouse', (event, ignore) => {
  if (!mainWindow) return;
  if (ignore) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    mainWindow.setIgnoreMouseEvents(false);
  }
});

ipcMain.on('quit-app', () => {
  app.quit();
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});