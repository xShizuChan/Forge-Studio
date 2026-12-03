# Puts "Forge Studio" on this user's desktop (made again if it is there already): it starts Studio in the background (the .bat's window closes at once).
# Run by Settings, Forge ("Put a shortcut on my desktop"), or by hand. Prints the shortcut's path.
# -IfOld: only redo a shortcut made before v1.3 (it ran "Forge Studio.vbs"); Studio runs this on every start.
param([string]$Desktop = [Environment]::GetFolderPath('Desktop'), [switch]$IfOld)   # Windows' own Desktop folder, wherever it is
$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
$lnk = Join-Path $Desktop 'Forge Studio.lnk'
$sh = New-Object -ComObject WScript.Shell
if ($IfOld -and !((Test-Path -LiteralPath $lnk) -and $sh.CreateShortcut($lnk).Arguments -like '*Forge Studio.vbs*')) { exit 0 }
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = Join-Path $studio 'Start Forge Studio.bat'
$s.Arguments = 'min'
$s.WindowStyle = 7   # minimized
$s.WorkingDirectory = $studio
$s.IconLocation = (Join-Path $studio 'icon.ico') + ',0'
$s.Description = 'Forge Studio (starts Forge too)'
$s.Save()
$lnk
