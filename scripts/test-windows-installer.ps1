# Installs, opens, updates and removes a sample launcher on a real Windows session, as a player would.
#   ./test-windows-installer.ps1 launcher-windows.exe SCREENSHOTS [OLDER.msi]
param([string]$Setup, [string]$Shots, [string]$OldMsi, [string]$Id = '11111111-2222-4333-8444-555555555555', [string]$Title = 'Échantillon Rock & Lave')
$ErrorActionPreference = 'Stop'
$Setup = (Resolve-Path $Setup).Path
New-Item -ItemType Directory -Force $Shots | Out-Null
$Shots = (Resolve-Path $Shots).Path
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class Ui {
  public delegate bool Each(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Each each, IntPtr data);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr window, int id);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
  public struct Rect { public int Left, Top, Right, Bottom; }
  public static IntPtr Find(uint pid) { IntPtr found = IntPtr.Zero; EnumWindows((w, d) => { uint p; GetWindowThreadProcessId(w, out p); if (p == pid && IsWindowVisible(w)) { found = w; return false; } return true; }, IntPtr.Zero); return found; }
  public static string Text(IntPtr window) { var text = new StringBuilder(256); GetWindowText(window, text, 256); return text.ToString(); }
}
'@
function Check($condition, $name) { if (!$condition) { throw "FAILED: $name" }; Write-Host "ok  $name" }
function Until($test, $seconds, $name) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  while (!($result = & $test)) { if ($watch.Elapsed.TotalSeconds -gt $seconds) { Shot 'failure' ([IntPtr]::Zero); throw "Timed out: $name" }; Start-Sleep -Milliseconds 100 }
  $result
}
function Shot($name, $window) {
  $rect = New-Object Ui+Rect
  if ($window -ne [IntPtr]::Zero) { [void][Ui]::SetForegroundWindow($window); Start-Sleep -Milliseconds 300; [void][Ui]::GetWindowRect($window, [ref]$rect) }
  else { $screen = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $rect.Right = $screen.Width; $rect.Bottom = $screen.Height }
  $bitmap = New-Object Drawing.Bitmap ([Math]::Max(1, $rect.Right - $rect.Left)), ([Math]::Max(1, $rect.Bottom - $rect.Top))
  [Drawing.Graphics]::FromImage($bitmap).CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
  $bitmap.Save((Join-Path $Shots "$name.png"))
}
function Press($window, $id) { [void][Ui]::PostMessage([Ui]::GetDlgItem($window, $id), 0xF5, [IntPtr]::Zero, [IntPtr]::Zero) }
function ButtonText($window) { [Ui]::Text([Ui]::GetDlgItem($window, 1)) }

$root = Join-Path $env:LOCALAPPDATA "Programs\PackPanel\$Id"
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) "$Title.lnk"
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) "$Title.lnk"
$uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PackPanel-$Id"
$oldRoot = Join-Path $env:LOCALAPPDATA "Programs\PackPanel\$Id-msi"

if ($OldMsi) {
  (Start-Process msiexec -ArgumentList '/i', "`"$((Resolve-Path $OldMsi).Path)`"", '/qn' -Wait -PassThru).ExitCode | ForEach-Object { Check ($_ -eq 0) 'older .msi installed' }
  Check (Test-Path "$oldRoot\PackPanel.exe") 'older launcher present'
}

# First installation, screen by screen.
$process = Start-Process $Setup -PassThru
$window = Until { $w = [Ui]::Find($process.Id); if ($w -ne [IntPtr]::Zero -and (ButtonText $w)) { $w } } 60 'setup window'
Start-Sleep 1
Write-Host "Title: $([Ui]::Text($window)) / button: $(ButtonText $window)"
Shot '1-welcome' $window
Press $window 1
Start-Sleep 3
Shot '2-installing' $window
[void](Until { (Test-Path $uninstallKey) -and (ButtonText $window) -match 'Play|Jouer' } 180 'end of installation')
Start-Sleep 1
Shot '3-done' $window
Press $window 2
Check ($process.WaitForExit(10000)) 'setup closes'

Check (Test-Path "$root\app\PackPanel.exe") 'program installed'
Check (Test-Path $desktop) 'desktop shortcut'
Check (Test-Path $menu) 'Start menu shortcut'
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($menu)
Check ($link.TargetPath -eq "$root\PackPanelStart.exe") 'shortcut opens the starter'
Check ($link.IconLocation -like "$root\launcher.ico*") 'shortcut icon'
$info = (Get-Item "$root\app\PackPanel.exe").VersionInfo
Check ($info.ProductName.Trim() -eq $Title -and $info.FileDescription.Trim() -eq $Title) "program is named after the pack ($($info.ProductName))"
[Drawing.Icon]::ExtractAssociatedIcon("$root\app\PackPanel.exe").ToBitmap().Save((Join-Path $Shots 'icon-program.png'))
[Drawing.Icon]::ExtractAssociatedIcon($Setup).ToBitmap().Save((Join-Path $Shots 'icon-setup.png'))
$entry = Get-ItemProperty $uninstallKey
Check ($entry.DisplayName -eq $Title -and $entry.Publisher -eq 'LAUNCH') 'listed in installed apps'
if ($OldMsi) {
  Check (!(Test-Path "$oldRoot\PackPanel.exe")) 'older .msi removed'
}

# The launcher opens from its shortcut and shows its window.
Invoke-Item $desktop
$running = Until { Get-Process PackPanel -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1 } 60 'launcher window'
Start-Sleep 6
Shot '4-launcher' $running.MainWindowHandle
Shot '5-desktop' ([IntPtr]::Zero)

# Setup refuses to touch an open launcher.
$silent = Start-Process $Setup -ArgumentList '/S' -PassThru -Wait
Check ($silent.ExitCode -ne 0 -and !$running.HasExited) 'open launcher is left alone'
Get-Process PackPanel -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2

# An update keeps the choice about the desktop.
Remove-Item $desktop
Set-ItemProperty "HKCU:\Software\PackPanel\Setup\$Id" Desktop 0
$silent = Start-Process $Setup -ArgumentList '/S' -PassThru -Wait
Check ($silent.ExitCode -eq 0) 'silent update'
Check (!(Test-Path $desktop) -and (Test-Path $menu)) 'update keeps the shortcut choice'
Check (!(Test-Path "$root\previous") -and !(Test-Path "$root\incoming")) 'no leftovers'

# Removal keeps the game files.
$games = Join-Path $env:APPDATA 'packpanel-desktop\game\instances\keep'
New-Item -ItemType Directory -Force $games | Out-Null
Copy-Item "$root\Uninstall.exe" "$env:TEMP\remove.exe"
$process = Start-Process "$env:TEMP\remove.exe" -ArgumentList "_?=$root" -PassThru
$window = Until { $w = [Ui]::Find($process.Id); if ($w -ne [IntPtr]::Zero -and (ButtonText $w)) { $w } } 30 'uninstall window'
Start-Sleep 1
Shot '6-uninstall' $window
Press $window 1
[void](Until { !(Test-Path $uninstallKey) -and (ButtonText $window) -match 'Close|Fermer' } 60 'end of removal')
Start-Sleep 1
Shot '7-removed' $window
Press $window 1
Check ($process.WaitForExit(10000)) 'uninstaller closes'
Check (!(Test-Path "$root\app") -and !(Test-Path $menu) -and !(Test-Path $desktop)) 'program and shortcuts removed'
Check (Test-Path $games) 'game files kept'
Write-Host 'All checks passed.'
