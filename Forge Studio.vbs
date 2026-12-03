' Forge Studio, with no console window: the desktop shortcut runs this through wscript.exe (a program without a console).
' Studio then starts Forge by itself (Settings, Forge). Studio's own messages go to logs\studio.log, Forge's to logs\forge.log.
' If Windows ever has no VBScript any more: use "Start Forge Studio.bat" instead (same thing, with a console window).
Option Explicit
Dim sh, fs, dir, logs
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
dir = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
logs = dir & "\logs"
If Not fs.FolderExists(logs) Then fs.CreateFolder logs

If sh.Run("cmd /c where node", 0, True) <> 0 Then
  MsgBox "Node.js is missing, so Forge Studio can't start." & vbCrLf & vbCrLf & "Install it from nodejs.org (the LTS version), then try again.", vbExclamation, "Forge Studio"
  WScript.Quit 1
End If

' Keep the log small: past 2 MB it becomes studio.prev.log (not while another Studio is writing to it).
On Error Resume Next
If fs.FileExists(logs & "\studio.log") Then
  If fs.GetFile(logs & "\studio.log").Size > 2097152 Then
    fs.DeleteFile logs & "\studio.prev.log"
    fs.MoveFile logs & "\studio.log", logs & "\studio.prev.log"
  End If
End If
' A Studio that is already running holds the log open; this second one only opens that Studio's page, so it writes nowhere.
Dim out: out = """logs\studio.log"""
Err.Clear
fs.OpenTextFile(logs & "\studio.log", 8, True).Close
If Err.Number <> 0 Then out = "NUL"
On Error GoTo 0

' STUDIO_HIDDEN: no console to close, so closing Studio's page is what ends it (Settings, Forge: "When I close Studio").
sh.Environment("Process")("STUDIO_HIDDEN") = "1"
sh.Run "cmd /c node server.mjs >> " & out & " 2>&1", 0, False
