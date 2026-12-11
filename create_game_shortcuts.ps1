param(
    [string]$Destination = $PSScriptRoot,
    [ValidateRange(1, 65535)][int]$Port = 5050
)

$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$wslProject = ([string](& wsl.exe --exec wslpath -a $project)).Trim()
if ($LASTEXITCODE -ne 0 -or -not $wslProject) { throw 'Could not find this project in WSL.' }
if (-not (Test-Path -LiteralPath $Destination -PathType Container)) { throw 'Shortcut destination does not exist.' }
$powershellPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shell = New-Object -ComObject WScript.Shell

foreach ($mode in @('Play', 'Stop')) {
    $shortcutPath = Join-Path $Destination "$mode Last Post.lnk"
    if (Test-Path -LiteralPath $shortcutPath) { throw "A shortcut already exists: $shortcutPath" }
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $powershellPath
    $python = "'" + ($wslProject + '/.venv/bin/python').Replace("'", "''") + "'"
    $helper = "'" + ($wslProject + '/local_game.py').Replace("'", "''") + "'"
    $stopArgument = if ($mode -eq 'Stop') { ' --stop' } else { '' }
    $dialog = "Add-Type -AssemblyName PresentationFramework;[System.Windows.MessageBox]::Show((`$result -join [char]10),'Last Post')|Out-Null"
    $invoke = "`$result=& wsl.exe --exec $python $helper --port $Port$stopArgument 2>&1;"
    $code = if ($mode -eq 'Play') {
        "$invoke if(`$LASTEXITCODE -eq 0){Start-Process 'http://127.0.0.1:$Port/'}else{$dialog}"
    } else { "$invoke $dialog" }
    $shortcut.Arguments = "-NoLogo -NoProfile -STA -WindowStyle Hidden -Command `"& { $code }`""
    if ($shortcut.Arguments.Length -ge 1023) { throw 'This project path is too long for a Windows shortcut.' }
    $shortcut.WorkingDirectory = $project
    $shortcut.Description = "$mode Last Post on port $Port"
    $shortcut.IconLocation = if ($mode -eq 'Play') { "$env:WINDIR\System32\shell32.dll,24" } else { "$env:WINDIR\System32\shell32.dll,131" }
    $shortcut.Save()
    Write-Output $shortcutPath
}
