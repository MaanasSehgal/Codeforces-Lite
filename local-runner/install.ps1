param(
    [string]$ExtensionId = "",
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js is required to run the installer script. Install Node.js from https://nodejs.org/"
    exit 1
}

if (-not (Test-Path "dist/install.cjs") -or -not (Test-Path "dist/index.cjs")) {
    Write-Host "Building local-runner..."
    npm install
    npm run build
}

$argsList = @("dist/install.cjs")
if ($Uninstall) {
    $argsList += "--uninstall"
} elseif ($ExtensionId -ne "") {
    $argsList += "--extension-id"
    $argsList += $ExtensionId
}

& node @argsList
