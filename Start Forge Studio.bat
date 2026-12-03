@echo off
:: Double-click to start Forge Studio with a console window (Studio's messages show there). Studio starts Forge itself, in the
:: background (Settings -> Forge; Forge's messages are in logs\forge.log). If Studio is already running, its page opens instead.
:: Closing this window ends Studio, and the Forge it started.
:: The "Forge Studio" desktop shortcut runs this with "min": Studio then runs in the background with no window (see below).
cd /d "%~dp0"
where node >nul 2>&1 || (echo Node.js is missing, so Forge Studio can't start. Install it from nodejs.org ^(the LTS version^), then try again. & pause & exit /b 1)
:: Restart Studio (top bar) ends Studio with code 75: it is started again here, in the same window.
set STUDIO_LAUNCHER=1
if /i "%~1"=="min" goto min
:console
node server.mjs
if %errorlevel%==75 (set STUDIO_RESTARTED=1& goto console)
pause
exit /b
:min
:: The desktop shortcut: Studio starts itself again in the background (no window) and this window closes at once.
:: Its messages go to logs\studio.log; closing Studio's page (or Quit in Settings) ends it, and the Forge it started.
if not exist logs mkdir logs
:: Keep the log small: past 2 MB it becomes studio.prev.log (not while a running Studio is writing to it).
if exist logs\studio.log for %%A in ("logs\studio.log") do if %%~zA GTR 2097152 move /y "logs\studio.log" "logs\studio.prev.log" >nul 2>&1
set STUDIO_HIDDEN=1
node server.mjs --background
