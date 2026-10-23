param([int]$AppProcessId,[ValidateSet('minimize','maximize','close','drag','resize','restore','maxcycle','click')][string]$Action,[double]$ClientX=[double]::NaN,[double]$ClientY=[double]::NaN)
$ErrorActionPreference='Stop'
$app=Get-Process -Id $AppProcessId
if($app.Path -ne [IO.Path]::GetFullPath($env:TEST_EXE)){throw 'Only designated test executable allowed'}
Add-Type @"
using System;using System.Runtime.InteropServices;using System.Text;
public class InputProbe {
 [StructLayout(LayoutKind.Sequential)]public struct P{public int X,Y;public P(int x,int y){X=x;Y=y;}}
 [StructLayout(LayoutKind.Sequential)]public struct R{public int L,T,Rt,B;}
 [StructLayout(LayoutKind.Sequential)]public struct T{public uint Size;public R Bounds;[MarshalAs(UnmanagedType.ByValArray,SizeConst=6)]public uint[] States;[MarshalAs(UnmanagedType.ByValArray,SizeConst=6)]public R[] Rects;}
 public delegate bool E(IntPtr h,IntPtr l);
 [DllImport("user32.dll")]public static extern bool EnumWindows(E p,IntPtr l);
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 public static IntPtr Find(uint id){IntPtr v=IntPtr.Zero;EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);var s=new StringBuilder(256);GetWindowText(h,s,256);if(p==id&&s.ToString()=="耳畔 · 华为耳机助手"){v=h;return false;}return true;},IntPtr.Zero);return v;}
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int z,uint flags);
 [DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);
 [DllImport("user32.dll")]public static extern bool GetClientRect(IntPtr h,out R r);
 [DllImport("user32.dll")]public static extern bool ClientToScreen(IntPtr h,ref P p);
 [DllImport("user32.dll")]public static extern uint GetDpiForWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
 [DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(P p);
 [DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);
 [DllImport("user32.dll")]public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
 [DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
 [DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll",EntryPoint="SendMessageW")]public static extern IntPtr TitleBarInfo(IntPtr h,uint m,IntPtr w,ref T t);
 [DllImport("dwmapi.dll")]public static extern int DwmGetWindowAttribute(IntPtr h,uint a,out R r,uint size);
 public static T Caption(IntPtr h){var t=new T{Size=(uint)Marshal.SizeOf(typeof(T)),States=new uint[6],Rects=new R[6]};TitleBarInfo(h,0x033f,IntPtr.Zero,ref t);return t;}
 public static int HitTest(IntPtr h,int x,int y){int point=unchecked((int)(((uint)(ushort)y<<16)|(ushort)x));return SendMessage(h,0x84,IntPtr.Zero,new IntPtr(point)).ToInt32();}
}
"@
function Get-CaptionTarget([IntPtr]$Window,[string]$Button){
 $index=switch($Button){'minimize'{2}'maximize'{3}'close'{5}default{throw 'Unknown caption target'}}
 $expected=switch($Button){'minimize'{8}'maximize'{9}'close'{20}}
 $caption=[InputProbe]::Caption($Window);$bounds=$caption.Rects[$index]
 if(($caption.States[$index] -band 0x18001) -ne 0 -or $bounds.Rt -le $bounds.L -or $bounds.B -le $bounds.T){throw 'System caption button unavailable; no input sent'}
 $dwm=[InputProbe+R]::new();$dwmResult=[InputProbe]::DwmGetWindowAttribute($Window,5,[ref]$dwm,16)
 $x=[int](($bounds.L+$bounds.Rt)/2);$y=[int](($bounds.T+$bounds.B)/2)
 return @{x=$x;y=$y;bounds=$bounds;expectedHitTest=$expected;dwmBounds=$dwm;dwmResult=$dwmResult;hitTest=[InputProbe]::HitTest($Window,$x,$y)}
}
[void][InputProbe]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
$h=[InputProbe]::Find($AppProcessId);if($h -eq [IntPtr]::Zero){throw 'Own window missing'}
if($Action -eq 'restore'){[void][InputProbe]::ShowWindow($h,9);[void][InputProbe]::SetWindowPos($h,[IntPtr]::Zero,120,100,1550,1350,4);exit}
if([InputProbe]::GetForegroundWindow() -ne $h){[void][InputProbe]::SetForegroundWindow($h)};Start-Sleep -Milliseconds 250
if([InputProbe]::GetForegroundWindow() -ne $h){throw 'Own test window not foreground; no input sent'}
$r=[InputProbe+R]::new();[void][InputProbe]::GetWindowRect($h,[ref]$r);$s=[InputProbe]::GetDpiForWindow($h)/96.0
$x=[int]($r.Rt-23*$s);$y=[int]($r.T+20*$s)
if($Action -eq 'maxcycle'){
 $steps=@()
 for($step=0;$step -lt 4;$step++){
  [void][InputProbe]::GetWindowRect($h,[ref]$r);$target=Get-CaptionTarget $h 'maximize';$x=$target.x;$y=$target.y
  $target.source='system-rectangle'
  if($step -lt 2){
   # Retain the original reproducer, then repeat with the OS rectangle midpoint.
   $s=[InputProbe]::GetDpiForWindow($h)/96.0;$x=[int]($r.Rt-69*$s);$y=[int]($r.T+20*$s)
   if($x -lt $target.bounds.L -or $x -ge $target.bounds.Rt -or $y -lt $target.bounds.T -or $y -ge $target.bounds.B){throw 'Legacy regression point is outside the system button rectangle; test geometry must be reviewed'}
   $target.source='original-regression-point';$target.x=$x;$target.y=$y;$target.hitTest=[InputProbe]::HitTest($h,$x,$y)
  }
  if($target.hitTest -ne $target.expectedHitTest){throw "System maximize/restore button has wrong hit test; no input sent: $($target|ConvertTo-Json -Compress -Depth 4)"}
  if([InputProbe]::GetForegroundWindow() -ne $h -or [InputProbe]::GetAncestor([InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y)),2) -ne $h){throw 'Own foreground changed; no input sent'}
  [void][InputProbe]::SetCursorPos($x,$y);Start-Sleep -Milliseconds 150
  if([InputProbe]::GetForegroundWindow() -ne $h -or [InputProbe]::GetAncestor([InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y)),2) -ne $h){throw 'Own foreground changed before click; no input sent'}
  [InputProbe]::mouse_event(2,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 60;[InputProbe]::mouse_event(4,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 1000
  $zoomed=[InputProbe]::IsZoomed($h);$steps+=@{step=$step;target=$target;windowBefore=$r;maximizedAfter=$zoomed}
  if($zoomed -ne ($step%2 -eq 0)){throw "Maximize/restore actual click failed at step $step ($($steps|ConvertTo-Json -Compress -Depth 6))"}
 };@{action='maxcycle';passed=$true;steps=$steps}|ConvertTo-Json -Compress -Depth 6;exit
}
switch($Action){'minimize'{$x=[int]($r.Rt-115*$s)}'maximize'{$x=[int]($r.Rt-69*$s)}'drag'{$x=[int]($r.L+200*$s)}'resize'{$x=$r.Rt-7;$y=[int](($r.T+$r.B)/2)}}
if($Action -eq 'click'){
 if([double]::IsNaN($ClientX) -or [double]::IsNaN($ClientY)){throw 'A control click requires explicit client coordinates'}
 $client=[InputProbe+R]::new();[void][InputProbe]::GetClientRect($h,[ref]$client)
 $point=[InputProbe+P]::new([int]($ClientX*$s),[int]($ClientY*$s))
 if($point.X -lt 0 -or $point.Y -lt 0 -or $point.X -ge $client.Rt -or $point.Y -ge $client.B){throw 'Requested control point is outside our client area; no input sent'}
 if(-not [InputProbe]::ClientToScreen($h,[ref]$point)){throw 'Client coordinate conversion failed; no input sent'}
 $x=$point.X;$y=$point.Y
}
$captionTarget=$null
if($Action -in @('minimize','maximize','close')){
 $captionTarget=Get-CaptionTarget $h $Action;$x=$captionTarget.x;$y=$captionTarget.y
 if($captionTarget.hitTest -ne $captionTarget.expectedHitTest){throw "System caption button has wrong hit test; no input sent: $($captionTarget|ConvertTo-Json -Compress -Depth 4)"}
}
$hit=[InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y))
if([InputProbe]::GetAncestor($hit,2) -ne $h){throw 'Input point belongs to another window; no input sent'}
[void][InputProbe]::SetCursorPos($x,$y);Start-Sleep -Milliseconds 150
if([InputProbe]::GetForegroundWindow() -ne $h -or [InputProbe]::GetAncestor([InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y)),2) -ne $h){throw 'Own foreground changed before click; no input sent'}
[InputProbe]::mouse_event(2,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 60
try{if($Action -in @('drag','resize')){for($i=1;$i -le 8;$i++){[void][InputProbe]::SetCursorPos(($x+5*$i),($y+3*$i));Start-Sleep -Milliseconds 25}}}finally{[InputProbe]::mouse_event(4,0,0,0,[UIntPtr]::Zero)}
Start-Sleep -Milliseconds 400
$after=[InputProbe+R]::new();[void][InputProbe]::GetWindowRect($h,[ref]$after)
@{action=$Action;point=@{x=$x;y=$y};receiverIsParent=$hit -eq $h;minimized=[InputProbe]::IsIconic($h);maximized=[InputProbe]::IsZoomed($h);before=$r;after=$after;captionTarget=$captionTarget}|ConvertTo-Json -Compress -Depth 5
