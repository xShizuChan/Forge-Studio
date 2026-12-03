# One-click setup for Forge Studio (run by "Install Forge Studio.bat"). Safe to run again: every step skips what is already there.
# 1. Node.js, git, uv, Python 3.13, ffmpeg and the Visual C++ runtime, through winget (Windows' own installer), only the ones that are missing.
# 2. Forge Neo: if Studio can already find one, it is used as it is. Otherwise a fresh copy is cloned next to Studio's folder
#    (sd-webui-forge-neo) with its Python 3.13 venv made by uv, the way Forge Neo's README recommends.
# 3. The "Forge Studio" desktop shortcut, then Studio starts (its first Forge start downloads Forge's packages, about 5 GB).
# -Check: only prints what would be done, changes nothing. -Fresh: install a new Forge next to Studio even if one is found.
param([switch]$Check, [switch]$Fresh)
$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
$forgeRepo = 'https://github.com/Haoming02/sd-webui-forge-classic'

function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Step($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Fail($t) { Say ''; Say $t Red; exit 1 }
function Has($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
# A program winget just installed is on the PATH in the registry, not yet in this window's copy of it.
function Reload-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }

Say 'Forge Studio setup' White
Say "Studio's folder: $studio"
if ($Check) { Say '(check only: nothing is installed or changed)' Yellow }

# ---------- 1. Tools ----------
Step 'Tools (Node.js, git, uv, Python, ffmpeg, C++ runtime)'
$tools = @(
  @{ cmd = 'node'; id = 'OpenJS.NodeJS.LTS'; name = 'Node.js'; url = 'https://nodejs.org' },
  @{ cmd = 'git';  id = 'Git.Git';           name = 'git';     url = 'https://git-scm.com/downloads' },
  @{ cmd = 'uv';   id = 'astral-sh.uv';      name = 'uv (sets up Forge''s Python)'; url = 'https://docs.astral.sh/uv/getting-started/installation/' },
  # A normal Python install, not uv's own download (that one failed to link on a test PC)
  @{ test = { (Has 'uv') -and $(cmd /c 'uv python find 3.13 --python-preference only-system >nul 2>&1'; $LASTEXITCODE -eq 0) }   # cmd: uv's warnings on stderr would stop PowerShell
     id = 'Python.Python.3.13'; name = 'Python 3.13'; url = 'https://www.python.org/downloads/' },
  @{ cmd = 'ffmpeg'; id = 'Gyan.FFmpeg';     name = 'ffmpeg (for Video mode)'; url = 'https://ffmpeg.org/download.html' },
  # PyTorch (Forge's engine) needs Microsoft's C++ runtime; most PCs have it already
  @{ test = { (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64' -ErrorAction SilentlyContinue).Installed -eq 1 }
     id = 'Microsoft.VCRedist.2015+.x64'; name = 'Microsoft Visual C++ runtime'; url = 'https://aka.ms/vs/17/release/vc_redist.x64.exe' })
foreach ($t in $tools) {
  if (-not $t.test) { $c = $t.cmd; $t.test = { Has $c }.GetNewClosure() }
  if (& $t.test) { Say "  $($t.name): already installed" Green; continue }
  if ($Check) { Say "  $($t.name): would install ($($t.id))" Yellow; continue }
  if (-not (Has 'winget')) { Fail "$($t.name) is missing and this PC has no winget to install it. Install it from $($t.url), then run this again." }
  Say "  $($t.name): installing..." Yellow
  winget install --id $t.id -e --source winget --accept-package-agreements --accept-source-agreements
  Reload-Path
  if (-not (& $t.test)) { Fail "$($t.name) did not install. Install it from $($t.url), then run this again." }
  Say "  $($t.name): installed" Green
}

# ---------- 2. Forge Neo ----------
Step 'Forge Neo'
# The places Studio itself looks (server.mjs findForgeDirs): folders with "forge" in their name, holding webui.bat or launch.py.
$home_ = [Environment]::GetFolderPath('UserProfile')
$bases = @('C:\', 'D:\', $home_, "$home_\Desktop", "$home_\Documents", "$home_\Downloads", (Split-Path -Parent $studio)) | Where-Object { Test-Path -LiteralPath $_ }
$isForge = { param($d) (Test-Path -LiteralPath "$d\webui.bat") -or (Test-Path -LiteralPath "$d\launch.py") }
$found = @(@('C:\sd-webui-forge-classic-neo\sd-webui-forge-classic-neo') | Where-Object { & $isForge $_ })
foreach ($b in $bases) {
  foreach ($d in Get-ChildItem -LiteralPath $b -Directory -Filter '*forge*' -ErrorAction SilentlyContinue) {
    if (& $isForge $d.FullName) { $found += $d.FullName }
    foreach ($m in @($d.Name, 'webui')) { if (& $isForge "$($d.FullName)\$m") { $found += "$($d.FullName)\$m" } }
  }
}
$found = @($found | Sort-Object -Unique)
$target = Join-Path (Split-Path -Parent $studio) 'sd-webui-forge-neo'

if (-not $Fresh -and $found.Count -gt 0 -and $found -notcontains $target) {   # our own copy from an earlier run: finish it below (each step skips what is done)
  Say '  Forge is already on this PC, Studio will use it:' Green
  $found | ForEach-Object { Say "    $_" }
  if ($found.Count -gt 1) { Say '  (more than one: pick yours in Studio, Settings -> Forge)' }
} else {
  $free = (Get-PSDrive ($target.Substring(0, 1))).Free / 1GB
  Say ("  Will install Forge Neo to $target ({0:N0} GB free; Forge needs about 15 GB plus your models)" -f $free)
  if ($free -lt 20) { Say '  Warning: less than 20 GB free on that drive.' Yellow }
  if (-not (Get-CimInstance Win32_VideoController | Where-Object Name -match 'NVIDIA')) {
    Say '  Warning: no NVIDIA graphics card found. Forge Neo is set up for NVIDIA here; AMD cards need the extra steps in Forge Neo''s README.' Yellow
  }
  if ($Check) { Say "  would run: git clone $forgeRepo --branch neo, then uv venv venv --python 3.13 --seed" Yellow }
  else {
    if (-not (Test-Path -LiteralPath "$target\webui.bat")) {
      if (Test-Path -LiteralPath $target) { Fail "$target already exists but is not Forge. Move or rename it, then run this again." }
      # core.longpaths: Forge has files deeper than Windows' old 260-character limit; kept in the copy's own config for updates
      git clone -c core.longpaths=true $forgeRepo $target --branch neo
      if ($LASTEXITCODE) {
        # the folder did not exist before this clone (checked just above, literally), so this only removes our half-made copy
        Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction SilentlyContinue
        Fail 'Downloading Forge Neo failed. Check your internet connection, then run this again.'
      }
    }
    if (-not (Test-Path -LiteralPath "$target\venv\Scripts\python.exe")) {
      Push-Location -LiteralPath $target
      try { uv venv venv --python 3.13 --seed --python-preference only-system } finally { Pop-Location }
      if ($LASTEXITCODE) { Fail 'Setting up Python for Forge failed (uv venv). Run this again; if it keeps failing, see Forge Neo''s README.' }
    }
    Say '  Forge Neo is ready (its own packages download on its first start).' Green
  }
}

# ---------- 3. Shortcut and start ----------
Step 'Desktop shortcut'
if ($Check) { Say '  would make "Forge Studio" on the desktop' Yellow }
else { & (Join-Path $PSScriptRoot 'make-shortcut.ps1') | Out-Null; Say '  "Forge Studio" is on your desktop.' Green }

Say ''
Say 'All set.' Green
Say 'The first time Forge starts it downloads its packages (about 5 GB) and can take 10 to 20 minutes.'
Say 'Studio shows "waiting for Forge" meanwhile; Settings -> Forge -> Show log shows the progress.'
if ($Check) { exit 0 }
$go = Read-Host 'Start Forge Studio now? (Y/n)'
if ($go -notmatch '^[nN]') { Start-Process -FilePath (Join-Path $studio 'Start Forge Studio.bat') -ArgumentList 'min' -WorkingDirectory $studio -WindowStyle Minimized }
