/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStorePayload({
  palette = 'sauge',
  themeClair = false,
  echelle = 1.15,
  bouclierAuDemarrage = false,
} = {}) {
  return {
    reglages: {
      nom: 'Sam',
      tel: '0612345678',
      palette,
      themeClair,
      echelle,
      bouclierAuDemarrage,
    },
    crises: [
      { id: 1, ts: 1790000000000, duree: 15, intensite: 3, declencheurs: ['Bruit'], note: 'Calme retrouvé é è à œ' },
    ],
    protocole: {
      coches: ['contact-pas-toucher'],
      libres: { contact: 'Merci' },
      contactNom: 'Sam',
      contactTel: '0612345678',
      fond: 'sombre',
    },
    liens: [
      { id: 1, nom: 'Pluie douce', url: 'https://exemple.org/pluie', ajoute: 1790000000100 },
    ],
    emotionsCoches: { jour: '2026-12-28', coches: {} },
    derniereSauvegarde: 1790000001000,
    nextCriseId: 2,
    nextLienId: 2,
  };
}

const checks = [
  {
    name: 'desktop/storage-store.js : persistance atomique indépendante de process.cwd(), extractThemeInit, anti-pollution et zéro .tmp',
    async run() {
      const { createDesktopStore, extractThemeInit } = require(path.join(ROOT, 'desktop', 'storage-store.js'));
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'refuge-store-'));
      const dataDir = path.join(tempRoot, 'data');
      const prevCwd = process.cwd();

      try {
        process.chdir(os.tmpdir());
        const store = createDesktopStore(dataDir);
        assert.equal(path.resolve(store.getInfo().dataDir), path.resolve(dataDir));
        assert.deepEqual(store.getThemeInitSync(), {
          palette: 'refuge',
          themeClair: false,
          echelle: 1,
          bouclierAuDemarrage: false,
        });

        if (typeof extractThemeInit === 'function') {
          assert.deepEqual(
            extractThemeInit({ reglages: { palette: 'lavande', themeClair: true, echelle: 1.35, bouclierAuDemarrage: true } }),
            { palette: 'lavande', themeClair: true, echelle: 1.35, bouclierAuDemarrage: true },
          );
          assert.deepEqual(
            extractThemeInit({ reglages: { palette: 'inconnue', echelle: 99 } }),
            { palette: 'refuge', themeClair: false, echelle: 1, bouclierAuDemarrage: false },
          );
        }

        const protoPayload = JSON.parse('{"__proto__":{"evil":true},"crises":[]}');
        assert.throws(() => store.saveData(protoPayload), /invalides/i);

        const nestedProto = { crises: JSON.parse('[{"constructor":{"polluted":true}}]') };
        assert.throws(() => store.saveData(nestedProto), /invalides/i);

        const payload = makeStorePayload({ palette: 'sauge', themeClair: true, echelle: 1.15, bouclierAuDemarrage: true });
        assert.equal(store.saveData(payload), true);
        assert.deepEqual(store.getThemeInitSync(), {
          palette: 'sauge',
          themeClair: true,
          echelle: 1.15,
          bouclierAuDemarrage: true,
        });

        store.saveWindowState({ width: 1120, height: 820, x: 48, y: 36 });

        const allFiles = fs.readdirSync(dataDir, { recursive: true }).map(String);
        assert.equal(allFiles.some((f) => f.endsWith('.tmp')), false, `Fichiers .tmp résiduels : ${allFiles.join(', ')}`);
        assert.ok(fs.existsSync(path.join(dataDir, 'refuge-store.json')));

        const reopened = createDesktopStore(dataDir);
        assert.deepEqual(reopened.getThemeInitSync(), {
          palette: 'sauge',
          themeClair: true,
          echelle: 1.15,
          bouclierAuDemarrage: true,
        });
        assert.equal(reopened.getData().crises[0].note, 'Calme retrouvé é è à œ');
        assert.equal(reopened.getData().reglages.nom, 'Sam');
        assert.deepEqual(reopened.getWindowState(), { width: 1120, height: 820, x: 48, y: 36 });
      } finally {
        process.chdir(prevCwd);
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    },
  },
  {
    name: 'desktop/storage-store.js : voix binaires (voix/<id>.bin + meta), validation id stricte et plafond 2 Mo',
    async run() {
      const { createDesktopStore } = require(path.join(ROOT, 'desktop', 'storage-store.js'));
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'refuge-voix-'));
      const dataDir = path.join(tempRoot, 'data');

      try {
        const store = createDesktopStore(dataDir);
        const bytes = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        store.saveVoiceNote(42, {
          audio: bytes,
          type: 'audio/webm',
          duree: 37,
          ts: 1790000005000,
        });

        const binPath = path.join(dataDir, 'voix', '42.bin');
        const metaPath = path.join(dataDir, 'voix', '42.meta.json');
        assert.ok(fs.existsSync(binPath), 'voix/42.bin doit exister');
        assert.ok(fs.existsSync(metaPath), 'voix/42.meta.json doit exister');
        assert.equal(fs.readFileSync(binPath).equals(bytes), true);

        const allFiles = fs.readdirSync(dataDir, { recursive: true }).map(String);
        assert.equal(allFiles.some((f) => f.endsWith('.tmp')), false);

        const relue = store.getVoiceNote(42);
        assert.ok(relue);
        assert.equal(relue.type, 'audio/webm');
        assert.equal(relue.duree, 37);
        assert.equal(Buffer.from(relue.audio).equals(bytes), true);

        const durees = store.listVoiceDurations();
        const duree42 = durees instanceof Map
          ? durees.get(42) ?? durees.get('42')
          : (durees?.[42] ?? durees?.['42']);
        assert.equal(duree42, 37);

        for (const badId of ['../evil', '..\\evil', '0', '01', '-5', 'abc', '1/2', '12345678901234567', '']) {
          assert.throws(() => store.saveVoiceNote(badId, { audio: bytes, type: 'audio/webm', duree: 1, ts: 1 }));
          assert.throws(() => store.getVoiceNote(badId));
          assert.throws(() => store.deleteVoiceNote(badId));
        }

        const tooBig = Buffer.alloc(2 * 1024 * 1024 + 1);
        assert.throws(() => store.saveVoiceNote(43, {
          audio: tooBig,
          type: 'audio/webm',
          duree: 300,
          ts: 1790000006000,
        }));
        assert.equal(store.getVoiceNote(43), null);

        store.deleteVoiceNote(42);
        assert.equal(store.getVoiceNote(42), null);
        assert.equal(fs.existsSync(binPath), false);
        assert.equal(fs.existsSync(metaPath), false);
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    },
  },
  {
    name: 'desktop/storage-store.js : quarantaine JSON corrompu (.corrupt-*) et nettoyage .tmp au démarrage',
    async run() {
      const { createDesktopStore } = require(path.join(ROOT, 'desktop', 'storage-store.js'));
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'refuge-corrupt-'));
      const dataDir = path.join(tempRoot, 'data');
      fs.mkdirSync(path.join(dataDir, 'voix'), { recursive: true });
      fs.writeFileSync(path.join(dataDir, 'refuge-store.json'), '{INVALID', 'utf8');
      fs.writeFileSync(path.join(dataDir, 'refuge-store.json.99.1.tmp'), 'stale', 'utf8');
      fs.writeFileSync(path.join(dataDir, 'voix', '5.bin.99.1.tmp'), 'stale', 'utf8');

      try {
        const store = createDesktopStore(dataDir);
        assert.equal(store.getData(), null);
        const rootFiles = fs.readdirSync(dataDir);
        assert.ok(rootFiles.some((f) => f.startsWith('refuge-store.json.corrupt-')));
        const allFiles = fs.readdirSync(dataDir, { recursive: true }).map(String);
        assert.equal(allFiles.some((f) => f.endsWith('.tmp')), false);
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    },
  },
  {
    name: 'desktop/shortcut-helper.js & CLI : création et relecture réelle de Refuge.lnk',
    async run() {
      if (process.platform !== 'win32') {
        console.log('  (ignoré hors Windows)');
        return;
      }
      const { createWindowsShortcutWithPowerShell, readWindowsShortcut } = require(
        path.join(ROOT, 'desktop', 'shortcut-helper.js'),
      );
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'refuge-lnk-'));
      const shortcutPath = path.join(tempRoot, 'Refuge-Test.lnk');
      const targetPath = process.execPath;
      const workingDirectory = path.join(ROOT, 'desktop');
      const iconPath = path.join(ROOT, 'desktop', 'assets', 'icon.ico');

      try {
        createWindowsShortcutWithPowerShell({
          shortcutPath,
          targetPath,
          arguments: `"${workingDirectory}"`,
          workingDirectory,
          description: 'Refuge Test',
          iconPath,
          appUserModelId: 'com.omnisysteme.refuge',
        });
        assert.ok(fs.existsSync(shortcutPath), 'Le fichier .lnk doit exister');
        const readBack = readWindowsShortcut(shortcutPath);
        assert.equal(path.resolve(readBack.targetPath), path.resolve(targetPath));
        assert.equal(path.resolve(readBack.workingDirectory), path.resolve(workingDirectory));
        if (fs.existsSync(iconPath)) {
          assert.ok(
            /icon\.ico,0$/i.test(readBack.iconLocation),
            `iconLocation doit se terminer par icon.ico,0 (obtenu : ${readBack.iconLocation})`,
          );
        }

        const cliDir = path.join(tempRoot, 'cli-desktop');
        const cliOut = execFileSync(
          process.execPath,
          [path.join(ROOT, 'desktop', 'scripts', 'create-desktop-shortcut.js'), '--dir', cliDir, '--json'],
          { encoding: 'utf8' },
        );
        const parsed = JSON.parse(cliOut.trim());
        assert.equal(parsed.ok, true);
        assert.ok(fs.existsSync(parsed.shortcutPath));
        assert.equal(path.basename(parsed.shortcutPath), 'Refuge.lnk');
        const cliReadBack = readWindowsShortcut(parsed.shortcutPath);
        assert.ok(cliReadBack.description.includes('Refuge'));
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    },
  },
];

let passed = 0;
let failed = 0;

for (const check of checks) {
  try {
    await check.run();
    passed += 1;
    console.log(`✓ ${check.name}`);
  } catch (error) {
    failed += 1;
    console.error(`✗ ${check.name}`);
    console.error(`  ${error.message}`);
  }
}

console.log(`\n${passed}/${checks.length} tests desktop-store réussis.`);
if (failed > 0) process.exitCode = 1;
