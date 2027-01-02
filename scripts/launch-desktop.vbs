' Opens AutoApply as a desktop app with no console window. The Desktop / Start Menu
' "AutoApply" shortcuts point here (scripts\install-shortcut.ps1 creates them).
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = root
exe = root & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
    MsgBox "AutoApply isn't fully installed. Run  npm install  in " & root & " and try again.", 48, "AutoApply"
Else
    sh.Run """" & exe & """ """ & root & "\electron\main.cjs""", 1, False
End If
