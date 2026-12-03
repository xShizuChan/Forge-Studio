' Only for desktop shortcuts made before v1.3: Studio points them at "Start Forge Studio.bat" on its next start. Safe to delete then.
CreateObject("WScript.Shell").Run """" & Replace(WScript.ScriptFullName, WScript.ScriptName, "") & "Start Forge Studio.bat"" min", 7, False
