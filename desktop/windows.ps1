$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$Root = Split-Path -Parent $PSScriptRoot
$Node = (Get-Command node.exe).Source
$Edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe","$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (!$Edge) { throw "Microsoft Edge required" }
if (!(Test-Path (Join-Path $Root 'dist/index.html'))) { throw "Web assets required" }
$env:NIUMAIL_DB = Join-Path $env:LOCALAPPDATA 'NiuMail\data.sqlite'
$Service = New-Object System.Diagnostics.Process
$Service.StartInfo.FileName = $Node
$Service.StartInfo.WorkingDirectory = $Root
$Service.StartInfo.Arguments = 'desktop/server.mjs'
$Service.StartInfo.UseShellExecute = $false
$Service.StartInfo.CreateNoWindow = $true
$Service.StartInfo.RedirectStandardOutput = $true
$Icon = New-Object System.Windows.Forms.NotifyIcon
function Show-NiuMailWindow {
    Start-Process -FilePath $Edge -ArgumentList '--app=http://127.0.0.1:5179/'
}
try {
    [void] $Service.Start()
    if ($Service.StandardOutput.ReadLine() -ne 'ready 5179') { throw 'Unable to start NiuMail on port 5179' }
    $Icon.Icon = [System.Drawing.SystemIcons]::Application
    $Icon.Text = 'NiuMail'
    $Menu = New-Object System.Windows.Forms.ContextMenuStrip
    [void] $Menu.Items.Add('Open NiuMail',$null,{ Show-NiuMailWindow })
    [void] $Menu.Items.Add('Quit',$null,{ [System.Windows.Forms.Application]::ExitThread() })
    $Icon.ContextMenuStrip = $Menu
    $Icon.add_DoubleClick({ Show-NiuMailWindow })
    $Icon.Visible = $true
    Show-NiuMailWindow
    [System.Windows.Forms.Application]::Run()
} finally {
    $Icon.Dispose()
    if (!$Service.HasExited) { $Service.Kill() }
    $Service.Dispose()
}
