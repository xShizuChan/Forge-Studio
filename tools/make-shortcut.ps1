# Puts "Forge Studio" on this user's desktop (made again if it is there already): it starts Studio with no console window.
# Run by Settings, Forge ("Put a shortcut on my desktop"), or by hand. Prints the shortcut's path.
param([string]$Desktop = [Environment]::GetFolderPath('Desktop'))   # Windows' own Desktop folder, wherever it is
$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
$lnk = Join-Path $Desktop 'Forge Studio.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$s.Arguments = '"' + (Join-Path $studio 'Forge Studio.vbs') + '"'
$s.WorkingDirectory = $studio
$s.IconLocation = (Join-Path $studio 'icon.ico') + ',0'
$s.Description = 'Forge Studio (starts Forge too)'
$s.Save()
$lnk
