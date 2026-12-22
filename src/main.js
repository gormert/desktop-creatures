const path = require('path');
const { app, BrowserWindow, ipcMain, screen, powerMonitor, Tray, Menu, nativeImage } = require('electron');

// Снижаем потребление RAM и убираем артефакты альфа-канала на других мониторах
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=128');
app.commandLine.appendSwitch('force-color-profile', 'srgb');

// Убирает пропадания прозрачного окна и просадки на Windows при работе с DWM
app.commandLine.appendSwitch('use-angle', 'd3d9');

let mainWindow = null;
let tray = null;
let isRecreating = false;
let isScreenLocked = false;
let isSleeping = false;
let isHiddenByUser = false;
let isUserPaused = false;
let isQuitting = false;
let resumeTimer = null;
let recreateTimer = null;
let savedCreaturesState = null;

const RECOVERY_WINDOW_MS = 60000;
const MAX_RECOVERY_ATTEMPTS = 3;
let recoveryTimestamps = [];

function clearPendingTimers() {
  if (resumeTimer) {
    clearTimeout(resumeTimer);
    resumeTimer = null;
  }
  if (recreateTimer) {
    clearTimeout(recreateTimer);
    recreateTimer = null;
  }
  isRecreating = false;
}

function fitWindowToPrimaryDisplay() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  mainWindow.setResizable(true);
  mainWindow.setBounds({ x, y, width, height });
  mainWindow.setResizable(false);
  ensureAlwaysOnTop();
}

function scheduleRecreate(delayMs) {
  if (isQuitting || isScreenLocked || isSleeping || isHiddenByUser) return;
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    resumeTimer = null;
    if (!isQuitting && !isScreenLocked && !isSleeping && !isHiddenByUser) {
      recreateWindow();
    }
  }, delayMs);
}

function scheduleRecoveryRecreate(delayMs = 450) {
  if (isQuitting || isScreenLocked || isSleeping || isHiddenByUser) return;
  const now = Date.now();
  recoveryTimestamps = recoveryTimestamps.filter((ts) => now - ts < RECOVERY_WINDOW_MS);
  if (recoveryTimestamps.length >= MAX_RECOVERY_ATTEMPTS) return;
  recoveryTimestamps.push(now);
  scheduleRecreate(delayMs);
}

function recreateWindow() {
  if (isQuitting || isRecreating) return;
  isRecreating = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    const oldWin = mainWindow;
    mainWindow = null;
    oldWin.removeAllListeners('closed');
    oldWin.destroy();
  }
  recreateTimer = setTimeout(() => {
    recreateTimer = null;
    if (!isQuitting && !isScreenLocked && !isSleeping && !isHiddenByUser) {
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
  if (isQuitting) return;
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;

  const win = new BrowserWindow({
    width,
    height,
    x,
    y,
    show: !isHiddenByUser,
    transparent: true,
    frame: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      spellcheck: false,
      enableWebSQL: false,
      backgroundThrottling: false,
      devTools: process.env.DEBUG_CREATURES === '1'
    }
  });
  mainWindow = win;

  win.loadFile('src/index.html');
  win.webContents.once('did-finish-load', () => {
    if (win !== mainWindow) return;
    if (isUserPaused || isHiddenByUser) {
      sendUserPause(true);
    }
    if (typeof powerMonitor.isOnBatteryPower === 'function') {
      sendPowerBattery(powerMonitor.isOnBatteryPower());
    }
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    if (win !== mainWindow) return;
    if (details && details.reason !== 'clean-exit' && details.reason !== 'killed') {
      scheduleRecoveryRecreate(450);
    }
  });
  win.setIgnoreMouseEvents(true, { forward: true });
  lastIgnoreMouseState = true;
  if (typeof win.setVisibleOnAllWorkspaces === 'function') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  ensureAlwaysOnTop();

  win.on('show', ensureAlwaysOnTop);
  win.on('restore', ensureAlwaysOnTop);

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });
}

let lastIgnoreMouseState = true;

ipcMain.on('set-ignore-mouse', (event, ignore) => {
  if (!mainWindow || mainWindow.isDestroyed() || isHiddenByUser) return;
  const nextIgnore = Boolean(ignore);
  if (nextIgnore === lastIgnoreMouseState) return;
  lastIgnoreMouseState = nextIgnore;
  if (nextIgnore) {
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

function sendUserPause(paused) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app-user-pause', Boolean(paused));
  }
}

function sendPowerBattery(onBattery) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app-power-battery', Boolean(onBattery));
  }
}

function getTrayIconPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'tray.ico')
    : path.join(__dirname, '..', 'build', 'tray.ico');
}

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: isHiddenByUser ? 'Показати' : 'Сховати',
      click: toggleWindowVisibility
    },
    {
      label: 'Пауза',
      type: 'checkbox',
      checked: isUserPaused,
      click: (item) => {
        isUserPaused = Boolean(item.checked);
        sendUserPause(isUserPaused || isHiddenByUser);
        updateTrayMenu();
      }
    },
    {
      label: 'Зцілити екран',
      enabled: !isHiddenByUser && !isUserPaused,
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray-clear-web');
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Вихід',
      click: () => app.quit()
    }
  ]);
  tray.setContextMenu(menu);
}

function toggleWindowVisibility() {
  isHiddenByUser = !isHiddenByUser;
  if (isHiddenByUser) {
    clearPendingTimers();
    if (mainWindow && !mainWindow.isDestroyed()) {
      const oldWin = mainWindow;
      mainWindow = null;
      oldWin.removeAllListeners('closed');
      oldWin.destroy();
    }
  } else if (!isSleeping && !isScreenLocked) {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
    } else {
      fitWindowToPrimaryDisplay();
      if (!mainWindow.isVisible()) mainWindow.show();
      sendUserPause(isUserPaused);
    }
  }
  updateTrayMenu();
}

function createTray() {
  if (tray) return;
  const iconPath = getTrayIconPath();
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon.isEmpty() ? iconPath : icon);
  tray.setToolTip('Insectarium');
  tray.on('click', toggleWindowVisibility);
  updateTrayMenu();
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!isQuitting && !isSleeping && !isScreenLocked) {
      if (isHiddenByUser) {
        toggleWindowVisibility();
      } else if (mainWindow && !mainWindow.isDestroyed()) {
        if (!mainWindow.isVisible()) mainWindow.show();
        ensureAlwaysOnTop();
      }
    }
  });

  app.whenReady().then(() => {
    app.on('child-process-gone', (_event, details) => {
      if (
        details &&
        details.type === 'GPU' &&
        details.reason !== 'clean-exit' &&
        details.reason !== 'killed'
      ) {
        scheduleRecoveryRecreate(500);
      }
    });

    createWindow();
    createTray();

    const hideBeforeSleep = () => {
      isSleeping = true;
      clearPendingTimers();
      sendPowerPause(true);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setIgnoreMouseEvents(true);
        lastIgnoreMouseState = true;
        mainWindow.hide();
      }
    };

    powerMonitor.on('suspend', hideBeforeSleep);
    powerMonitor.on('on-battery', () => sendPowerBattery(true));
    powerMonitor.on('on-ac', () => sendPowerBattery(false));

    powerMonitor.on('lock-screen', () => {
      isScreenLocked = true;
      hideBeforeSleep();
    });

    powerMonitor.on('resume', () => {
      isSleeping = false;
      // Если экран ещё заблокирован — ждём unlock-screen, чтобы не создавать окно на экране блокировки
      if (!isScreenLocked && !isHiddenByUser) {
        scheduleRecreate(1000);
      }
    });

    powerMonitor.on('unlock-screen', () => {
      isScreenLocked = false;
      isSleeping = false;
      if (!isHiddenByUser) {
        scheduleRecreate(800);
      }
    });

    screen.on('display-metrics-changed', fitWindowToPrimaryDisplay);
    screen.on('display-added', fitWindowToPrimaryDisplay);
    screen.on('display-removed', fitWindowToPrimaryDisplay);
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  clearPendingTimers();
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

app.on('window-all-closed', () => {
  if (!isRecreating && !isSleeping && !isScreenLocked && !isHiddenByUser && process.platform !== 'darwin') app.quit();
});