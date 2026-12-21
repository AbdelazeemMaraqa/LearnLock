// Start LearnLock at login. macOS/Windows: login items. Linux: ~/.config/autostart/learnlock.desktop
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const linuxFile = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'learnlock.desktop');

// In development (`npm start`) the binary is Electron itself; registering it would start a bare Electron at login.
const canRegister = () => app.isPackaged;

function set(enabled) {
  if (!canRegister()) return false;
  if (process.platform === 'linux') {
    const f = linuxFile();
    if (!enabled) { try { fs.unlinkSync(f); } catch { /* none */ } return true; }
    const exec = process.env.APPIMAGE || process.execPath;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=LearnLock\nExec="${exec}" --hidden\nX-GNOME-Autostart-enabled=true\nTerminal=false\n`);
    return true;
  }
  app.setLoginItemSettings({ openAtLogin: !!enabled, args: ['--hidden'] });
  return true;
}

function get() {
  if (process.platform === 'linux') return fs.existsSync(linuxFile());
  return app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin;
}

module.exports = { set, get, canRegister };
