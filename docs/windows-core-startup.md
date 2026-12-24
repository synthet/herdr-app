# Windows cookbook for herdr-core startup

If shells feel slow under load, compare the scheduled launch with the running
server. Windows [task priority](https://learn.microsoft.com/en-us/windows/win32/taskschd/taskschedulerschema-priority-settingstype-element)
defaults to **7** (Below normal). Use **4** (Normal) for interactive terminals.
A child can inherit reduced priority. Per-application power throttling and
processor affinity are separate settings.

## Check the existing setup

From the Synth Mux checkout on the target PC, run these read-only checks.

```powershell
./scripts/windows-core-priority.ps1
Get-CimInstance Win32_Process -Filter "Name='herdr-core.exe'" |
    Select-Object ProcessId, SessionId, Priority, @{
        Name = 'Role'
        Expression = { if ($_.CommandLine -match '\b(serve|hold|connect)\b') { $Matches[1] } }
    }
```

Compare `serve` and `hold` with a shell or agent they started. Process base
priority **8** is Normal and **6** is Below normal. A Normal `connect` client
can attach to a Below normal server. Session 0 is a background session.
If desktop sign-in should take over, check the session IDs and the sign-in
script's last log timestamp. A successful launcher exit alone cannot confirm
the handoff. Do not stop a working core to test it.

The script checks these task identities and their expected launch actions.

| Task | Expected action |
| --- | --- |
| `\Herdr core` or `\herdr-core-logon` | `herdr-core.exe server start` |
| `\herdr-core-logon-repair` | PowerShell running `herdr-core-repair\repair.ps1` |
| `\Herdr\herdr-core-boot` | `herdr-boot.exe` |
| `\Herdr\herdr-core-signin` | Headless console running PowerShell 7 and `herdr-signin.ps1` |

An empty report means no matching tasks were visible. Check custom task names,
startup shortcuts and services separately. Without elevation, Windows can hide
another account's tasks and leave `Role` blank for its processes.

## Register a new desktop launch

The desktop installer leaves startup to the owner. Only use this example
when a new logon task is wanted and there is no existing launcher. Run it
as the intended desktop user. For a temporary first start, a boot launcher
or a repair task, preserve its own trigger, action and principal and pass
the same priority when constructing its settings. The other settings let the
task start on battery power and remove the default 72-hour limit.

```powershell
$core = Join-Path $env:LOCALAPPDATA 'Programs\herdr-core\herdr-core.exe'
if (!(Test-Path -LiteralPath $core -PathType Leaf)) { throw 'Install herdr-core first' }
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $core -Argument 'server start'
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -Priority 4 -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'herdr-core-logon' -Action $action -Principal $principal `
    -Trigger $trigger -Settings $settings -ErrorAction Stop
./scripts/windows-core-priority.ps1
```

## Repair existing tasks

Review the preview, including the task paths, and obtain approval before applying.
Use an elevated shell only if the task permissions require it.

```powershell
./scripts/windows-core-priority.ps1 -Apply -WhatIf
./scripts/windows-core-priority.ps1 -Apply
./scripts/windows-core-priority.ps1
```

The repair changes only priority 7 on recognized tasks. It keeps existing
settings, skips other priorities and unexpected actions, and verifies the
saved priority after each write. Save the before/after rows. If a write fails,
that task's row says `Failed`, the remaining tasks are still tried and the
script exits with code 1. Rerun the audit to see the saved priorities.

To undo a repair, open the specific task in PowerShell with
`Get-ScheduledTask`, set its existing `Settings.Priority` back to the recorded
value and pass those settings to `Set-ScheduledTask` with that exact task path
and name.

No running process is changed. Check the server and a fresh shell again
after the next planned start. If the priority reverts, correct the script
that registered the task again.
