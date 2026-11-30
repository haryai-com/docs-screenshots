# Windows: see the screen, read it, click it (scripts/win/screen.mjs runs this).
#   screen.ps1 snap <out.png>          the whole screen
#   screen.ps1 ocr <in.png> <lang>     JSON lines of text with boxes (Windows.Media.Ocr)
#   screen.ps1 click <x> <y>           a left click
#   screen.ps1 paste <text-file>       the file's text pasted (UTF-8)
#   screen.ps1 key <keys>              SendKeys
#   screen.ps1 size                    the screen's size
#   screen.ps1 window <process>        the process's main window, in screen pixels
param([string]$cmd, [string]$a, [string]$b)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class Mouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
}
"@
[Mouse]::SetProcessDPIAware() | Out-Null
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
switch ($cmd) {
  "window" {
    $p = Get-Process -Name $a -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
    $r = New-Object Mouse+RECT; [Mouse]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
    "{""x"":$($r.Left),""y"":$($r.Top),""width"":$($r.Right - $r.Left),""height"":$($r.Bottom - $r.Top)}"
  }
  "size" { "{""width"":$($screen.Width),""height"":$($screen.Height)}" }
  "snap" {
    $bmp = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
    $bmp.Save($a, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
  }
  "click" {
    [Mouse]::SetCursorPos([int]$a, [int]$b) | Out-Null; Start-Sleep -Milliseconds 80
    [Mouse]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [Mouse]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
  }
  "paste" {
    Set-Clipboard -Value ([System.IO.File]::ReadAllText($a, [System.Text.Encoding]::UTF8))
    [System.Windows.Forms.SendKeys]::SendWait("^v")
  }
  "key" { [System.Windows.Forms.SendKeys]::SendWait($a) }
  "ocr" {
    [void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
    [void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
    [void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
    [void][Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
    function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path $a).Path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new($b))
    if ($null -eq $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $out = foreach ($line in $result.Lines) {
      $ws = $line.Words; $x0 = ($ws | ForEach-Object { $_.BoundingRect.X } | Measure-Object -Minimum).Minimum
      $y0 = ($ws | ForEach-Object { $_.BoundingRect.Y } | Measure-Object -Minimum).Minimum
      $x1 = ($ws | ForEach-Object { $_.BoundingRect.X + $_.BoundingRect.Width } | Measure-Object -Maximum).Maximum
      $y1 = ($ws | ForEach-Object { $_.BoundingRect.Y + $_.BoundingRect.Height } | Measure-Object -Maximum).Maximum
      [pscustomobject]@{ text = $line.Text; x = $x0; y = $y0; width = $x1 - $x0; height = $y1 - $y0 }
    }
    ConvertTo-Json -Compress -InputObject @($out)
  }
}
