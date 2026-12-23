# Tactical Strike — Windows desktop app

This branch adds an Electron desktop shell around the existing Three.js game and Express/Socket.IO server.

## Requirements
- Windows 10 or 11 (64-bit)
- Node.js 20 LTS or newer
- npm

## Run in development
1. Install Node.js from https://nodejs.org/
2. Open this repository folder in PowerShell or VS Code.
3. Run:

```powershell
npm install
npm run dev
```

The desktop window starts the existing game server on http://127.0.0.1:3000. Account data is stored in the user's Windows application-data folder.

## Build a Windows installer

```powershell
npm run dist
```

The NSIS installer is written to the `release` folder.

## Current limitations
- This first desktop milestone embeds the existing server locally.
- Accounts and multiplayer rooms are local to this installation. It does **not** yet connect different computers over the public internet.
- Internet multiplayer will require a shared hosted server and a configurable server URL.
- The existing Three.js game is packaged as a Windows desktop app; it is not being rewritten in this milestone.

## Security
The Electron renderer has context isolation enabled and Node.js integration disabled. Do not enable Node integration in the game window.
