param([Parameter(Mandatory=$true)][int]$AppProcessId,[ValidateSet("native-desktop-mica.png","native-desktop-mica-dark.png","settings-dark.png","settings-menu-dark.png","features-dark.png","center-mica-light.png","center-mica-dark.png")][string]$OutputName="native-desktop-mica.png",[switch]$Release,[switch]$Center)
$ErrorActionPreference='Stop'
$app=Get-Process -Id $AppProcessId
$kind=if($Release){'release'}else{'debug'}
$outputDir=if($env:TEST_OUTPUT_DIR){'..\'+$env:TEST_OUTPUT_DIR}elseif($Release){'..\evidence\release'}else{'..\evidence'}
$expected=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot ('..\src-tauri\target\'+$kind+'\huawei-audio.exe')))
if($env:TEST_EXE){
 $expected=[IO.Path]::GetFullPath($env:TEST_EXE)
 if(-not $env:TEST_EXE_SHA256 -or (Get-FileHash -LiteralPath $expected).Hash -ne $env:TEST_EXE_SHA256){throw 'Test executable hash mismatch'}
}
if($app.Path -ne $expected){throw 'Screenshot is limited to this project test executable'}
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class NativeEvidence {
 [StructLayout(LayoutKind.Sequential)] public struct Rect {public int Left,Top,Right,Bottom;}
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 public delegate bool EnumProc(IntPtr h,IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p,IntPtr l);
 public static IntPtr FindOwned(uint pid,string title){IntPtr found=IntPtr.Zero;EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid){var s=new System.Text.StringBuilder(256);GetWindowText(h,s,256);if(s.ToString()==title){found=h;return false;}}return true;},IntPtr.Zero);return found;}

 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string cls,string title);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
 [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,System.Text.StringBuilder s,int n);
 [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h,ref Point p);
 [StructLayout(LayoutKind.Sequential)] public struct Point {public int X,Y;}
 [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h,int a,out int v,int size);
}
'@
$foreground=[NativeEvidence]::GetForegroundWindow()
$wantedTitle=if($Center){'耳畔 · 控制中心'}else{'耳畔 · 华为耳机助手'}
$hwnd=[NativeEvidence]::FindOwned([uint32]$AppProcessId,$wantedTitle)
if($hwnd -eq [IntPtr]::Zero){throw "Own named window unavailable: $wantedTitle"}
$owner=0u;[void][NativeEvidence]::GetWindowThreadProcessId($hwnd,[ref]$owner)
if($owner -ne $AppProcessId){throw 'Refusing to capture another app'}
$offscreen=$hwnd -ne $foreground
[void][NativeEvidence]::SetThreadDpiAwarenessContext([IntPtr]::new(-4));
$rect=[NativeEvidence+Rect]::new();[void][NativeEvidence]::GetWindowRect($hwnd,[ref]$rect)
$dpi=[NativeEvidence]::GetDpiForWindow($hwnd);$scale=$dpi/96.0;if($dpi -eq 0){throw "Invalid own window DPI"}
$title=[Text.StringBuilder]::new(256);[void][NativeEvidence]::GetWindowText($hwnd,$title,256)
$origin=[NativeEvidence+Point]::new();[void][NativeEvidence]::ClientToScreen($hwnd,[ref]$origin)
$hits=@{}
foreach($entry in @(@('drag',200,20),@('minimize',(($rect.Right-$rect.Left)/$scale-115),20),@('maximize',(($rect.Right-$rect.Left)/$scale-69),20),@('close',(($rect.Right-$rect.Left)/$scale-23),20))){$px=[int]($rect.Left+$entry[1]*$scale);$py=[int]($rect.Top+$entry[2]*$scale);$lp=($py -shl 16) -bor ($px -band 65535);$hits[$entry[0]]=[NativeEvidence]::SendMessage($hwnd,0x84,[IntPtr]::Zero,[IntPtr]::new($lp)).ToInt64()}
@{title=$title.ToString();clientTopInset=$origin.Y-$rect.Top;dpi=$dpi;hitTests=$hits;captureMethod=$(if($offscreen){'PrintWindow own HWND'}else{'CopyFromScreen own foreground HWND'})}|ConvertTo-Json -Depth 4|Set-Content (Join-Path $PSScriptRoot ($outputDir+'\'+$(if($Center){$OutputName+'.frame.json'}else{'native-frame.json'})))
[void][NativeEvidence]::SendMessage($hwnd,0x2A2,[IntPtr]::Zero,[IntPtr]::Zero)
$backdrop=0;$hr=[NativeEvidence]::DwmGetWindowAttribute($hwnd,38,[ref]$backdrop,4)
$darkMode=0;$darkHr=[NativeEvidence]::DwmGetWindowAttribute($hwnd,20,[ref]$darkMode,4)
@{process='huawei-audio';dwmResult=$hr;systemBackdropType=$backdrop;darkMode=$darkMode;darkModeResult=$darkHr;meaning='2 = DWMSBT_MAINWINDOW (Mica)';width=$rect.Right-$rect.Left;height=$rect.Bottom-$rect.Top}|ConvertTo-Json|Set-Content (Join-Path $PSScriptRoot ($outputDir+'\'+$(if($Center){$OutputName+'.dwm.json'}else{'native-dwm.json'})))
if($OutputName -eq 'native-desktop-mica-dark.png' -and $darkHr -eq 0 -and $darkMode -ne 1){throw 'DWM dark theme was not applied'}
$bmp=[Drawing.Bitmap]::new($rect.Right-$rect.Left,$rect.Bottom-$rect.Top)
$g=[Drawing.Graphics]::FromImage($bmp)
if($offscreen){$dc=$g.GetHdc();try{if(-not [NativeEvidence]::PrintWindow($hwnd,$dc,2)){throw 'Own-window PrintWindow failed'}}finally{$g.ReleaseHdc($dc)}}else{$g.CopyFromScreen($rect.Left,$rect.Top,0,0,$bmp.Size)}
$colors=[Collections.Generic.HashSet[int]]::new()
for($x=20;$x -lt $bmp.Width;$x+=40){for($y=20;$y -lt $bmp.Height;$y+=40){[void]$colors.Add($bmp.GetPixel($x,$y).ToArgb())}}
if($colors.Count -lt 4){$g.Dispose();$bmp.Dispose();throw 'Desktop capture returned uniform pixels (locked/unavailable desktop); not valid UI evidence'}
$bmp.Save([IO.Path]::GetFullPath((Join-Path $PSScriptRoot ($outputDir+'\'+$OutputName))))
$g.Dispose();$bmp.Dispose()
