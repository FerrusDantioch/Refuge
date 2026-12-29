/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const desktopApi = Object.freeze({
  isDesktop: true,
  storage: Object.freeze({
    getThemeInitSync: () => {
      try {
        return ipcRenderer.sendSync('storage:get-theme-init-sync');
      } catch {
        return { palette: 'refuge', themeClair: false, echelle: 1, bouclierAuDemarrage: false };
      }
    },
    getInfo: () => ipcRenderer.invoke('storage:get-info'),
    getData: () => ipcRenderer.invoke('storage:get-data'),
    saveData: (payload) => ipcRenderer.invoke('storage:save-data', payload),
    replaceAll: (payload) => ipcRenderer.invoke('storage:replace-all', payload),
    getVoiceNote: (id) => ipcRenderer.invoke('storage:get-voice', id),
    saveVoiceNote: (id, payload) => ipcRenderer.invoke('storage:save-voice', id, payload),
    deleteVoiceNote: (id) => ipcRenderer.invoke('storage:delete-voice', id),
    listVoiceDurations: () => ipcRenderer.invoke('storage:list-voice-durations'),
  }),
  backup: Object.freeze({
    saveJson: (payload) => ipcRenderer.invoke('backup:save-json', payload),
    openJson: () => ipcRenderer.invoke('backup:open-json'),
    saveFile: (payload) => ipcRenderer.invoke('backup:save-file', payload),
  }),
  shell: Object.freeze({
    openDataDir: () => ipcRenderer.invoke('shell:open-data-dir'),
  }),
  shortcut: Object.freeze({
    create: () => ipcRenderer.invoke('shortcut:create'),
  }),
  external: Object.freeze({
    open: (url) => ipcRenderer.invoke('external:open', String(url ?? '')),
  }),
  onMenuAction: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('ui:menu-action', listener);
    return () => ipcRenderer.removeListener('ui:menu-action', listener);
  },
});

contextBridge.exposeInMainWorld('omniDesktop', desktopApi);
