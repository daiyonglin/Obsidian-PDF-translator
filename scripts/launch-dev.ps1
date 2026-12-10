param(
    [switch]$SkipOpen
)

$ErrorActionPreference = 'Stop'
$exe = 'D:\Obsidian\Obsidian.exe'
$profile = 'E:\Obsidian-plugin\.dev-profile'
$port = 9223
$repo = 'E:\Obsidian-plugin\pdf-translator'

function Wait-Cdp {
    for ($i = 0; $i -lt 40; $i++) {
        try {
            $null = Invoke-WebRequest "http://127.0.0.1:$port/json/list" -UseBasicParsing -TimeoutSec 2
            return $true
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    return $false
}

# 1. Start isolated instance if CDP is not reachable
try {
    $null = Invoke-WebRequest "http://127.0.0.1:$port/json/list" -UseBasicParsing -TimeoutSec 2
} catch {
    Start-Process $exe -ArgumentList @("--user-data-dir=$profile", "--remote-debugging-port=$port")
    if (-not (Wait-Cdp)) { throw 'CDP not ready' }
}

Set-Location $repo

# 2. Open dev vault when the starter screen is shown
$targets = (Invoke-WebRequest "http://127.0.0.1:$port/json/list" -UseBasicParsing).Content | ConvertFrom-Json
$starter = $targets | Where-Object { $_.url -like '*starter.html*' }
if ($starter -and -not $SkipOpen) {
    node scripts/cdp.mjs eval "window.electron.ipcRenderer.sendSync('vault-open', 'E:\\Obsidian-plugin\\dev-vault', false)"
    Start-Sleep -Seconds 8
}

# 3. Show and focus the window
node scripts/cdp.mjs eval "(() => { const w = window.electron.remote.getCurrentWindow(); w.setBounds({x: 80, y: 60, width: 1400, height: 900}); w.show(); w.focus(); return 'visible'; })()"

# 4. Open the sample PDF when the active view is not a PDF
$viewType = node scripts/cdp.mjs eval "app.workspace.activeLeaf?.view?.getViewType?.() ?? 'none'"
if ($viewType -ne 'pdf') {
    node scripts/cdp.mjs eval "(async () => { const file = app.vault.getAbstractFileByPath('sample-paper.pdf'); if (!file) return 'missing'; await app.workspace.getLeaf(true).openFile(file); return 'opened'; })()"
    Start-Sleep -Seconds 3
}

# 5. Report state
node scripts/cdp.mjs eval "JSON.stringify({vault: app.vault.getName(), plugin: !!app.plugins.plugins['pdf-translator'], view: app.workspace.activeLeaf?.view?.getViewType?.(), pages: document.querySelectorAll('.page[data-page-number]').length, spans: document.querySelectorAll('.textLayer span').length})"
