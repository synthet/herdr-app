# SPDX-License-Identifier: Apache-2.0
# Audit by default. Only repair the background default on known core launchers.
[CmdletBinding(SupportsShouldProcess)]
param([switch]$Apply)
$ErrorActionPreference = 'Stop'

function Test-CoreAction($Task) {
    if ($Task.Actions.Count -ne 1) { return $false }
    $action = $Task.Actions[0]
    $exe = [IO.Path]::GetFileName($action.Execute)
    $arguments = [string]$action.Arguments
    switch ($Task.TaskName) {
        'herdr-core-boot' { return $exe -eq 'herdr-boot.exe' -and !$arguments.Trim() }
        'herdr-core-signin' {
            return $exe -eq 'conhost.exe' -and
                $arguments -match '^--headless\s+"?([^"]*\\)?pwsh\.exe"?\s+.*-File\s+"?[^"]*\\herdr-signin\.ps1"?\s*$'
        }
        'herdr-core-logon-repair' {
            return $exe -eq 'powershell.exe' -and
                $arguments -match '(^|\s)-File\s+"?[^"]*\\herdr-core-repair\\repair\.ps1"?(\s+-DelaySeconds\s+\d+)?\s*$'
        }
        default { return $exe -eq 'herdr-core.exe' -and $arguments.Trim() -eq 'server start' }
    }
}

$known = @(
    '\Herdr core', '\herdr-core-logon', '\herdr-core-logon-repair',
    '\Herdr\herdr-core-boot', '\Herdr\herdr-core-signin'
)
foreach ($task in Get-ScheduledTask) {
    $key = $task.TaskPath + $task.TaskName
    if ($key -notin $known) { continue }
    $before = $task.Settings.Priority
    $after = $before
    $status = 'Custom priority'
    if (!(Test-CoreAction $task)) {
        $status = 'Unexpected action'
    } elseif ($before -eq 4) {
        $status = 'Normal'
    } elseif ($before -eq 7) {
        $status = 'Below normal'
        if ($Apply -and $PSCmdlet.ShouldProcess($key, 'Set task priority to Normal (4)')) {
            $target = @{ TaskPath = $task.TaskPath; TaskName = $task.TaskName }
            $settings = $task.Settings
            $settings.Priority = 4
            Set-ScheduledTask @target -Settings $settings | Out-Null
            $after = (Get-ScheduledTask @target).Settings.Priority
            if ($after -ne 4) { throw "Priority verification failed for $key" }
            $status = 'Repaired'
        }
    }
    [pscustomobject]@{ Task = $key; Before = $before; After = $after; Status = $status }
}
