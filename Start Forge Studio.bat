@echo off
:: Double-click to start Forge Studio with a console window (Studio's messages show there). Studio starts Forge itself, in the
:: background (Settings -> Forge; Forge's messages are in logs\forge.log). If Studio is already running, its page opens instead.
:: Closing this window ends Studio, and the Forge it started.
:: The "Forge Studio" desktop shortcut runs this minimized with "min": messages go to logs\studio.log, and closing Studio's page ends Studio.
cd /d "%~dp0"
where node >nul 2>&1 || (echo Node.js is missing, so Forge Studio can't start. Install it from nodejs.org ^(the LTS version^), then try again. & pause & exit /b 1)
if /i not "%~1"=="min" (node server.mjs & pause & exit /b)
title Forge Studio
if not exist logs mkdir logs
:: Keep the log small: past 2 MB it becomes studio.prev.log (not while another Studio is writing to it).
if exist logs\studio.log for %%A in ("logs\studio.log") do if %%~zA GTR 2097152 move /y "logs\studio.log" "logs\studio.prev.log" >nul 2>&1
:: A Studio that is already running holds the log open; this second one only opens that Studio's page, so it writes nowhere.
set "OUT=logs\studio.log"
(type nul >> "logs\studio.log") 2>nul || set "OUT=NUL"
echo Forge Studio is running. Its messages go to logs\studio.log.
echo Closing this window, or Studio's page, ends Studio.
set STUDIO_HIDDEN=1
node server.mjs >> "%OUT%" 2>&1
