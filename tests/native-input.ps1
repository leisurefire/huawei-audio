param([int]$AppProcessId,[ValidateSet('minimize','maximize','close','drag','resize','restore','maxcycle')][string]$Action)
$ErrorActionPreference='Stop'
$app=Get-Process -Id $AppProcessId
if($app.Path -ne [IO.Path]::GetFullPath($env:TEST_EXE)){throw 'Only designated test executable allowed'}
Add-Type @"
using System;using System.Runtime.InteropServices;using System.Text;
public class InputProbe {
 [StructLayout(LayoutKind.Sequential)]public struct P{public int X,Y;public P(int x,int y){X=x;Y=y;}}
 [StructLayout(LayoutKind.Sequential)]public struct R{public int L,T,Rt,B;}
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
 [DllImport("user32.dll")]public static extern uint GetDpiForWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
 [DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(P p);
 [DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);
 [DllImport("user32.dll")]public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
 [DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
 [DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsZoomed(IntPtr h);
}
"@
[void][InputProbe]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
$h=[InputProbe]::Find($AppProcessId);if($h -eq [IntPtr]::Zero){throw 'Own window missing'}
if($Action -eq 'restore'){[void][InputProbe]::ShowWindow($h,9);[void][InputProbe]::SetWindowPos($h,[IntPtr]::Zero,120,100,1550,1350,4);exit}
if([InputProbe]::GetForegroundWindow() -ne $h){[void][InputProbe]::SetForegroundWindow($h)};Start-Sleep -Milliseconds 250
if([InputProbe]::GetForegroundWindow() -ne $h){throw 'Own test window not foreground; no input sent'}
$r=[InputProbe+R]::new();[void][InputProbe]::GetWindowRect($h,[ref]$r);$s=[InputProbe]::GetDpiForWindow($h)/96.0
$x=[int]($r.Rt-23*$s);$y=[int]($r.T+20*$s)
if($Action -eq 'maxcycle'){
 for($step=0;$step -lt 2;$step++){
  [void][InputProbe]::GetWindowRect($h,[ref]$r);$x=[int]($r.Rt-69*$s);$y=[int]($r.T+20*$s)
  if([InputProbe]::GetForegroundWindow() -ne $h -or [InputProbe]::GetAncestor([InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y)),2) -ne $h){throw 'Own foreground changed; no input sent'}
  [void][InputProbe]::SetCursorPos($x,$y);Start-Sleep -Milliseconds 150
  if([InputProbe]::GetForegroundWindow() -ne $h -or [InputProbe]::GetAncestor([InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y)),2) -ne $h){throw 'Own foreground changed before click; no input sent'}
  [InputProbe]::mouse_event(2,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 60;[InputProbe]::mouse_event(4,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 1000
  if([InputProbe]::IsZoomed($h) -ne ($step -eq 0)){$receiver=[InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y));$lp=($y -shl 16) -bor ($x -band 65535);$ht=[InputProbe]::SendMessage($h,0x84,[IntPtr]::Zero,[IntPtr]::new($lp));throw "Maximize/restore actual click failed at step $step (x=$x y=$y scale=$s receiverIsParent=$($receiver -eq $h) hitTest=$ht)"}
 };@{action='maxcycle';passed=$true}|ConvertTo-Json -Compress;exit
}
switch($Action){'minimize'{$x=[int]($r.Rt-115*$s)}'maximize'{$x=[int]($r.Rt-69*$s)}'drag'{$x=[int]($r.L+200*$s)}'resize'{$x=$r.Rt-7;$y=[int](($r.T+$r.B)/2)}}
$hit=[InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y))
if([InputProbe]::GetAncestor($hit,2) -ne $h){throw 'Input point belongs to another window; no input sent'}
[void][InputProbe]::SetCursorPos($x,$y);Start-Sleep -Milliseconds 150
if([InputProbe]::GetForegroundWindow() -ne $h -or [InputProbe]::GetAncestor([InputProbe]::WindowFromPoint([InputProbe+P]::new($x,$y)),2) -ne $h){throw 'Own foreground changed before click; no input sent'}
[InputProbe]::mouse_event(2,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 60
try{if($Action -in @('drag','resize')){for($i=1;$i -le 8;$i++){[void][InputProbe]::SetCursorPos(($x+5*$i),($y+3*$i));Start-Sleep -Milliseconds 25}}}finally{[InputProbe]::mouse_event(4,0,0,0,[UIntPtr]::Zero)}
Start-Sleep -Milliseconds 400
$after=[InputProbe+R]::new();[void][InputProbe]::GetWindowRect($h,[ref]$after)
@{action=$Action;receiverIsParent=$hit -eq $h;minimized=[InputProbe]::IsIconic($h);maximized=[InputProbe]::IsZoomed($h);before=$r;after=$after}|ConvertTo-Json -Compress
