// The macOS menu bar. The page handles its own keys (⌘N, ⌘K, ⌘B, ⌘J, ⌘/), so
// none of them appear here. ⇧⌘N does: the menu only gets a key the page did
// not handle, which is what makes it work with no window open.
import { Menu } from "electron";

export function montaMenu(novaJanela) {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: "appMenu" },
    { label: "File", submenu: [
      { label: "New Window", accelerator: "Shift+Command+N", click: () => novaJanela() },
      { type: "separator" },
      { role: "close", label: "Close Window" },
    ] },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
  ]));
}
