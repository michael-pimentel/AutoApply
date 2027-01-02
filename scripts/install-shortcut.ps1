# Adds an "AutoApply" icon to your Desktop and Start Menu. Clicking it starts AutoApply
# (database, web app, and the daily job pull if it hasn't run today) and opens it in its
# own window; closing the window shuts it all down. Nothing runs at Windows startup.
#
#   powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1 -Uninstall
param([switch]$Uninstall)

$repo = Split-Path -Parent $PSScriptRoot
$places = @(
    [Environment]::GetFolderPath('Desktop'),
    (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs')
)
foreach ($dir in $places) {
    $lnk = Join-Path $dir 'AutoApply.lnk'
    if ($Uninstall) { Remove-Item $lnk -ErrorAction SilentlyContinue; continue }
    $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
    $sc.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
    $sc.Arguments = '"' + (Join-Path $repo 'scripts\launch-desktop.vbs') + '"'
    $sc.WorkingDirectory = $repo
    $sc.IconLocation = (Join-Path $repo 'public\autoapply.ico') + ',0'
    $sc.Description = 'AutoApply -- daily job applications'
    $sc.Save()
    Write-Host "Created $lnk"
}
if ($Uninstall) { Write-Host 'Removed the AutoApply shortcuts.' }
