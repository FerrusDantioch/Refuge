/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SHORTCUT_FILENAME = 'Refuge.lnk';
const SHORTCUT_DESCRIPTION = 'Refuge — Repères de calme, bouclier sensoriel et journal personnel (Omni-Système)';
const APP_USER_MODEL_ID = 'com.omnisysteme.refuge';

function resolveShortcutTarget({
  desktopRoot = path.resolve(__dirname),
  isPackaged = false,
  execPath = process.execPath,
} = {}) {
  const root = path.resolve(desktopRoot);
  const icoPath = path.join(root, 'assets', 'icon.ico');
  const hasIco = fs.existsSync(icoPath);

  if (isPackaged && execPath && fs.existsSync(execPath)) {
    return {
      mode: 'packaged',
      targetPath: execPath,
      arguments: '',
      workingDirectory: path.dirname(execPath),
      iconPath: hasIco ? icoPath : execPath,
      description: SHORTCUT_DESCRIPTION,
      appUserModelId: APP_USER_MODEL_ID,
    };
  }

  const builtExe = path.join(root, 'dist', 'Refuge-win32-x64', 'Refuge.exe');
  if (fs.existsSync(builtExe)) {
    return {
      mode: 'exe',
      targetPath: builtExe,
      arguments: '',
      workingDirectory: path.dirname(builtExe),
      iconPath: hasIco ? icoPath : builtExe,
      description: SHORTCUT_DESCRIPTION,
      appUserModelId: APP_USER_MODEL_ID,
    };
  }

  const electronExe = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (fs.existsSync(electronExe)) {
    return {
      mode: 'electron',
      targetPath: electronExe,
      arguments: `"${root}"`,
      workingDirectory: root,
      iconPath: hasIco ? icoPath : electronExe,
      description: SHORTCUT_DESCRIPTION,
      appUserModelId: APP_USER_MODEL_ID,
    };
  }

  const cmdLauncher = path.join(root, 'lancer-refuge.cmd');
  return {
    mode: 'cmd',
    targetPath: cmdLauncher,
    arguments: '',
    workingDirectory: root,
    iconPath: hasIco ? icoPath : '',
    description: SHORTCUT_DESCRIPTION,
    appUserModelId: APP_USER_MODEL_ID,
  };
}

function buildShortcutPowerShellScript(spec, { shortcutPath = '', desktopDir = '' } = {}) {
  const payload = {
    shortcutPath: shortcutPath ? path.resolve(shortcutPath) : '',
    desktopDir: desktopDir ? path.resolve(desktopDir) : '',
    shortcutFilename: SHORTCUT_FILENAME,
    targetPath: String(spec.targetPath || ''),
    arguments: String(spec.arguments || ''),
    workingDirectory: String(spec.workingDirectory || ''),
    description: String(spec.description || SHORTCUT_DESCRIPTION),
    iconLocation: spec.iconPath ? `${spec.iconPath},0` : '',
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');

  return [
    "$ErrorActionPreference = 'Stop'",
    '$OutputEncoding = [System.Text.Encoding]::UTF8',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    `$cfg = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payloadB64}')) | ConvertFrom-Json`,
    'if ($cfg.shortcutPath) { $shortcutPath = $cfg.shortcutPath } elseif ($cfg.desktopDir) { $shortcutPath = Join-Path $cfg.desktopDir $cfg.shortcutFilename } else { $shortcutPath = Join-Path ([Environment]::GetFolderPath("Desktop")) $cfg.shortcutFilename }',
    '$parentDir = Split-Path -Parent $shortcutPath',
    'if ($parentDir -and -not (Test-Path -LiteralPath $parentDir)) { New-Item -ItemType Directory -Path $parentDir -Force | Out-Null }',
    '$shell = New-Object -ComObject WScript.Shell',
    '$lnk = $shell.CreateShortcut($shortcutPath)',
    '$lnk.TargetPath = $cfg.targetPath',
    '$lnk.Arguments = $cfg.arguments',
    '$lnk.WorkingDirectory = $cfg.workingDirectory',
    '$lnk.Description = $cfg.description',
    'if ($cfg.iconLocation) { $lnk.IconLocation = $cfg.iconLocation }',
    '$lnk.Save()',
    'Write-Output ([PSCustomObject]@{ ok = $true; shortcutPath = $shortcutPath; targetPath = $lnk.TargetPath; arguments = $lnk.Arguments; workingDirectory = $lnk.WorkingDirectory; iconLocation = $lnk.IconLocation; description = $lnk.Description } | ConvertTo-Json -Compress)',
  ].join('\n');
}

function runPowerShellScript(scriptText) {
  const encoded = Buffer.from(scriptText, 'utf16le').toString('base64');
  const stdout = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { encoding: 'utf8', windowsHide: true },
  );
  return stdout.trim();
}

function createWindowsShortcutWithPowerShell(specOrOptions, maybeOptions = {}) {
  if (process.platform !== 'win32') {
    throw new Error('La création de raccourci Bureau .lnk est réservée à Windows.');
  }

  let spec = specOrOptions || {};
  let options = maybeOptions || {};
  if (!spec.targetPath && spec.desktopRoot) {
    options = spec;
    spec = resolveShortcutTarget(spec);
  } else if (!spec.targetPath) {
    spec = { ...resolveShortcutTarget(), ...spec };
  }

  const scriptText = buildShortcutPowerShellScript(spec, {
    shortcutPath: options.shortcutPath || spec.shortcutPath || '',
    desktopDir: options.desktopDir || spec.desktopDir || '',
  });
  const raw = runPowerShellScript(scriptText);
  const parsed = JSON.parse(raw);
  return {
    ...parsed,
    iconPath: spec.iconPath || '',
    mode: spec.mode || 'custom',
    appUserModelId: spec.appUserModelId || APP_USER_MODEL_ID,
  };
}

function readWindowsShortcut(shortcutPath) {
  if (process.platform !== 'win32') {
    throw new Error('La lecture de raccourci .lnk est réservée à Windows.');
  }

  const resolved = path.resolve(shortcutPath);
  const pathB64 = Buffer.from(resolved, 'utf8').toString('base64');
  const scriptText = [
    "$ErrorActionPreference = 'Stop'",
    '$OutputEncoding = [System.Text.Encoding]::UTF8',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    `$lnkPath = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${pathB64}'))`,
    '$shell = New-Object -ComObject WScript.Shell',
    '$lnk = $shell.CreateShortcut($lnkPath)',
    'Write-Output ([PSCustomObject]@{ fullName = $lnk.FullName; targetPath = $lnk.TargetPath; arguments = $lnk.Arguments; workingDirectory = $lnk.WorkingDirectory; iconLocation = $lnk.IconLocation; description = $lnk.Description } | ConvertTo-Json -Compress)',
  ].join('\n');

  return JSON.parse(runPowerShellScript(scriptText));
}

module.exports = {
  SHORTCUT_FILENAME,
  SHORTCUT_DESCRIPTION,
  APP_USER_MODEL_ID,
  resolveShortcutTarget,
  buildShortcutPowerShellScript,
  createWindowsShortcutWithPowerShell,
  readWindowsShortcut,
};
