# SPDX-License-Identifier: Apache-2.0
# The fake scheduler returns copies so a change must be written and read back.
$ErrorActionPreference = 'Stop'
$tool = Join-Path $PSScriptRoot 'windows-core-priority.ps1'
function Fixture($Path, $Name, $Exe, $Arguments, $Priority = 7) {
    [pscustomobject]@{
        TaskPath = $Path
        TaskName = $Name
        Actions = @([pscustomobject]@{ Execute = $Exe; Arguments = $Arguments })
        Settings = [pscustomobject]@{ Priority = $Priority; Enabled = $false }
    }
}
$tasks = @(
    Fixture '\' 'Herdr core' 'herdr-core.exe' 'server start'
    Fixture '\' 'herdr-core-logon' 'C:\Tools\herdr-core.exe' 'server start'
    Fixture '\' 'herdr-core-logon-repair' 'powershell.exe' '-File "C:\herdr-core-repair\repair.ps1"'
    Fixture '\Herdr\' 'herdr-core-boot' 'C:\Tools\herdr-boot.exe' ''
    Fixture '\Herdr\' 'herdr-core-signin' 'conhost.exe' '--headless pwsh.exe -File "C:\Tools\herdr-signin.ps1"'
    Fixture '\Other\' 'herdr-core-logon' 'herdr-core.exe' 'server start'
    Fixture '\' 'another-task' 'herdr-core.exe' 'server start'
)
$writes = [Collections.Generic.List[string]]::new()
function Get-ScheduledTask($TaskPath, $TaskName) {
    $tasks | Where-Object { !$TaskName -or ($_.TaskPath -eq $TaskPath -and $_.TaskName -eq $TaskName) } | ConvertTo-Json -Depth 5 | ConvertFrom-Json | ForEach-Object { $_ }
}
function Set-ScheduledTask($TaskName, $TaskPath, $Settings) {
    if ($Settings.Enabled) { throw 'Changed an unrelated setting' }
    $writes.Add("$TaskPath$TaskName")
    foreach ($t in $tasks) {
        if ($t.TaskName -eq $TaskName -and $t.TaskPath -eq $TaskPath -and !$ignoreWrite) {
            $t.Settings.Priority = $Settings.Priority
        }
    }
}

$report = @(& $tool)
if ($report.Count -ne 5 -or $writes.Count) { throw 'Expected a read-only audit of five tasks' }
$null = & $tool -Apply -WhatIf
if ($writes.Count) { throw 'WhatIf wrote settings' }
$null = & $tool -Apply
if ($writes.Count -ne 5 -or ($tasks[0..4].Settings.Priority -ne 4).Count) {
    throw 'Every matching startup task must explicitly use Normal priority'
}
if (($tasks[5..6].Settings.Priority -ne 7).Count) { throw 'Changed unrelated tasks' }
$null = & $tool -Apply
if ($writes.Count -ne 5) { throw 'Repeated repair wrote settings' }

$tasks[0].Settings.Priority = 5
$tasks[1].Settings.Priority = 7
$tasks[1].Actions[0].Execute = 'other.exe'
$tasks[2].Settings.Priority = 7
$tasks[2].Actions[0].Arguments = '-File "C:\Other\repair.ps1"'
$null = & $tool -Apply
if ($writes.Count -ne 5) { throw 'Changed a custom priority or unexpected action' }

# Text after -Command is part of the command, not the launcher arguments.
$tasks[4].Settings.Priority = 7
$tasks[2].Actions[0].Arguments = '-NoProfile -Command Write-Output -File "C:\herdr-core-repair\repair.ps1"'
$tasks[4].Actions[0].Arguments = '--headless pwsh.exe -Command Write-Output -File "C:\Tools\herdr-signin.ps1"'
$report = @(& $tool -Apply)
if ($writes.Count -ne 5 -or @($report | Where-Object Status -eq 'Unexpected action').Count -ne 3) {
    throw 'A command mentioning the expected script must not qualify for repair'
}

$tasks[2].Actions[0].Arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -File "C:\User Data\herdr-core-repair\repair.ps1" -DelaySeconds 10'
$tasks[4].Actions[0].Arguments = '--headless "C:\Program Files\PowerShell\7\pwsh.exe" -NoProfile -NonInteractive -File "C:\User Data\herdr-signin.ps1"'
$null = & $tool -Apply
if ($writes.Count -ne 7 -or ($tasks[2,4].Settings.Priority -ne 4).Count) {
    throw 'Expected both scheduled PowerShell launch forms to match'
}

$tasks[3].Settings.Priority = 7
$ignoreWrite = $true
try {
    $null = & $tool -Apply
    throw 'A failed readback should fail the repair'
} catch {
    if ($_.Exception.Message -notmatch 'verification failed') { throw }
}
'Windows core priority tests passed'
