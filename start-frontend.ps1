param(
    [switch]$Https
)

$ErrorActionPreference = "Stop"
Set-Location "$PSScriptRoot\frontend"

if ($Https) {
    $env:VITE_HTTPS = "true"
    Write-Host "Starting Frontend with HTTPS enabled for Smartphone Camera / WebXR access..." -ForegroundColor Green
} else {
    $env:VITE_HTTPS = "false"
    Write-Host "Starting Frontend on http://localhost:5173 ..." -ForegroundColor Green
}

& npm.cmd run dev
