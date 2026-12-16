const { app, BrowserWindow, ipcMain, screen, powerMonitor } = require('electron');

// Снижаем потребление RAM и убираем артефакты альфа-канала на других мониторах
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');
app.commandLine.appendSwitch('force-color-profile', 'srgb');

// Убирает пропадания прозрачного окна и просадки на Windows при работе с DWM
app.commandLine.appendSwitch('use-angle', 'd3d9');
app.commandLine.appendSwitch('disable-gpu-vsync');

let mainWindow = null;
let isRecreating = false;
let isScreenLocked = false;
let isSleeping = false;
let resumeTimer = null;
let recreateTimer = null;
let savedCreaturesState = null;

function recreateWindow() {
  if (isRecreating) return;
  isRecreating = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    const oldWin = mainWindow;
    mainWindow = null;
    oldWin.removeAllListeners('closed');
    oldWin.destroy();
  }
  recreateTimer = setTimeout(() => {
    recreateTimer = null;
    if (!isScreenLocked && !isSleeping) {
      createWindow();
    }
    isRecreating = false;
  }, 150);
}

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
      backgroundThrottling: false,
      devTools: process.env.DEBUG_CREATURES === '1'
    }
  });

  mainWindow.loadFile('src/index.html');
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  ensureAlwaysOnTop();

  mainWindow.on('show', ensureAlwaysOnTop);
  mainWindow.on('restore', ensureAlwaysOnTop);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('set-ignore-mouse', (event, ignore) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (ignore) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    mainWindow.setIgnoreMouseEvents(false);
  }
});

ipcMain.on('save-creatures-state', (_event, state) => {
  if (state && typeof state === 'object') {
    savedCreaturesState = state;
  }
});

ipcMain.on('get-creatures-state', (event) => {
  event.returnValue = savedCreaturesState;
});

ipcMain.on('quit-app', () => {
  app.quit();
});

function sendPowerPause(paused) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app-power-pause', paused);
  }
}

app.whenReady().then(() => {
  createWindow();

  const scheduleRecreate = (delayMs) => {
    if (resumeTimer) clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => {
      resumeTimer = null;
      recreateWindow();
    }, delayMs);
  };

  const hideBeforeSleep = () => {
    isSleeping = true;
    if (resumeTimer) {
      clearTimeout(resumeTimer);
      resumeTimer = null;
    }
    if (recreateTimer) {
      clearTimeout(recreateTimer);
      recreateTimer = null;
      isRecreating = false;
    }
    sendPowerPause(true);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
      mainWindow.hide();
    }
  };

  powerMonitor.on('suspend', hideBeforeSleep);

  powerMonitor.on('lock-screen', () => {
    isScreenLocked = true;
    hideBeforeSleep();
  });

  powerMonitor.on('resume', () => {
    isSleeping = false;
    // Если экран ещё заблокирован — ждём unlock-screen, чтобы не создавать окно на экране блокировки
    if (!isScreenLocked) {
      scheduleRecreate(1000);
    }
  });

  powerMonitor.on('unlock-screen', () => {
    isScreenLocked = false;
    isSleeping = false;
    scheduleRecreate(800);
  });

  screen.on('display-metrics-changed', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const { width, height } = screen.getPrimaryDisplay().workAreaSize;
    mainWindow.setBounds({ x: 0, y: 0, width, height });
  });
});

app.on('window-all-closed', () => {
  if (!isRecreating && !isSleeping && !isScreenLocked && process.platform !== 'darwin') app.quit();
});