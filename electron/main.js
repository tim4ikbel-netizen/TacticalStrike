import { app, BrowserWindow, dialog, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const GAME_URL = `http://127.0.0.1:${PORT}`;
let mainWindow;

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(`${GAME_URL}/healthz`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("The local Tactical Strike server did not start on port 3000.");
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 680,
    show: false, backgroundColor: "#080b10", autoHideMenuBar: true,
    title: "Tactical Strike",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  await mainWindow.loadURL(GAME_URL);
}

app.whenReady().then(async () => {
  app.setAppUserModelId("com.tacticalstrike.desktop");
  process.env.PORT = String(PORT);
  process.env.DATA_DIR = path.join(app.getPath("userData"), "data");
  try {
    await import("../server.js");
    await waitForServer();
    await createWindow();
  } catch (error) {
    dialog.showErrorBox("Tactical Strike could not start", error?.stack || String(error));
    app.quit();
  }
});
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
