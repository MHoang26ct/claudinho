// The macOS menu bar. The page handles its own keys (⌘N, ⌘K, ⌘B, ⌘J, ⌘/), so
// none of them appear here. ⇧⌘N does: the menu only gets a key the page did
// not handle, which is what makes it work with no window open.
import { Menu } from "electron";

// ⌘W belongs to what is in front inside the window: a shell, a tab of the side panel, the music player, then the window itself.
const fecha = (win) => { if (!win) return; if (win.webContents.isCrashed()) win.close(); else win.webContents.send("fecha_frente"); };

export function montaMenu(novaJanela) {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: "appMenu" },
    { label: "File", submenu: [
      { label: "New Window", accelerator: "Shift+Command+N", click: () => novaJanela() },
      { type: "separator" },
      { label: "Close", accelerator: "Command+W", click: (_i, win) => fecha(win) },
      { role: "close", label: "Close Window", accelerator: "Shift+Command+W" },
    ] },
    { role: "editMenu" },
    // the usual View menu without Reload: it would end every shell and lose what is being typed
    { label: "View", submenu: [
      { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" },
      { type: "separator" },
      { role: "togglefullscreen" }, { role: "toggleDevTools" },
    ] },
    { role: "windowMenu" },
  ]));
}
