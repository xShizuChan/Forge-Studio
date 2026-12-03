@echo off
:: Double-click to set everything up: Node.js, git and uv (only what is missing), Forge Neo (only if this PC has none yet),
:: and the "Forge Studio" desktop shortcut. Safe to run again. Details: tools\install.ps1.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\install.ps1" %*
pause
