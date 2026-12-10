param(
    [string]$Vault = 'D:\Obsidian-Note'
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$dest = Join-Path $Vault '.obsidian\plugins\pdf-translator'

if (-not (Test-Path (Join-Path $Vault '.obsidian'))) {
    throw "Not an Obsidian vault: $Vault"
}
if (-not (Test-Path (Join-Path $repo 'main.js'))) {
    throw "main.js not found. Run 'npm run build' first."
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item (Join-Path $repo 'main.js') $dest -Force
Copy-Item (Join-Path $repo 'manifest.json') $dest -Force
if (Test-Path (Join-Path $repo 'styles.css')) {
    Copy-Item (Join-Path $repo 'styles.css') $dest -Force
}

Write-Host "Installed pdf-translator to: $dest"
Write-Host "Enable it in Obsidian: Settings -> Community plugins -> PDF 划词翻译"
Write-Host "If the plugin is not listed, restart Obsidian once."
