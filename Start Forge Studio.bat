@echo off
:: Double-click to start Forge Studio with a console window (Studio's messages show there). Studio starts Forge itself, in the
:: background (Settings -> Forge; Forge's messages are in logs\forge.log). If Studio is already running, its page opens instead.
:: Closing this window ends Studio, and the Forge it started. Without a window: the "Forge Studio" desktop shortcut.
cd /d "%~dp0"
node server.mjs
pause
