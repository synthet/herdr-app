# SPDX-License-Identifier: Apache-2.0
# Audit by default. Only repair the background default on known core launchers.
[CmdletBinding(SupportsShouldProcess)]
param([switch]$Apply)
$ErrorActionPreference = 'Stop'

function Test-CoreAction($Task) {
    if ($Task.Actions.Count -ne 1) { return $false }
    $action = $Task.Actions[0]
    # The path may be quoted. GetFileName throws on quotes in Windows PowerShell 5.1.
    $exe = ([string]$action.Execute).Trim('"') -replace '^.*[\\/]'
    $arguments = [string]$action.Arguments
    # Only allow known switches before -File. A script path in a command string is unrelated.
    $file = '(?:-NoProfile\s+|-NonInteractive\s+|-WindowStyle\s+Hidden\s+)*-File\s+'
    $folder = '[a-z]:\\(?:[^"\\]+\\)*'
    $plainFolder = '[a-z]:\\(?:[^\s"\\]+\\)*'
    switch ($Task.TaskName) {
        'herdr-core-boot' { return $exe -eq 'herdr-boot.exe' -and !$arguments.Trim() }
        'herdr-core-signin' {
            $shell = '--headless\s+(?:"(?:{0})?pwsh\.exe"|(?:{1})?pwsh\.exe)\s+' -f $folder, $plainFolder
            $path = '(?:"{0}herdr-signin\.ps1"|{1}herdr-signin\.ps1)' -f $folder, $plainFolder
            return $exe -eq 'conhost.exe' -and $arguments -match "^$shell$file$path\s*$"
        }
        'herdr-core-logon-repair' {
            $path = '(?:"{0}herdr-core-repair\\repair\.ps1"|{1}herdr-core-repair\\repair\.ps1)' -f $folder, $plainFolder
            return $exe -eq 'powershell.exe' -and $arguments -match "^$file$path(\s+-DelaySeconds\s+\d+)?\s*$"
        }
        default { return $exe -eq 'herdr-core.exe' -and $arguments.Trim() -eq 'server start' }
    }
}

$known = @(
    '\Herdr core', '\herdr-core-logon', '\herdr-core-logon-repair',
    '\Herdr\herdr-core-boot', '\Herdr\herdr-core-signin'
)
$failed = $false
# Scheduler cmdlets ignore this script's error preference, so ask each one to stop.
foreach ($task in Get-ScheduledTask -ErrorAction Stop) {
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
            # Unknown until it is read back.
            $after = $null
            try {
                Set-ScheduledTask @target -Settings $settings -ErrorAction Stop | Out-Null
                $after = (Get-ScheduledTask @target -ErrorAction Stop).Settings.Priority
                if ($after -ne 4) { throw 'Priority verification failed' }
                $status = 'Repaired'
            } catch {
                # Keep going, so every task still gets a row.
                $status = 'Failed'
                $failed = $true
                Write-Error "${key}: $($_.Exception.Message)" -ErrorAction Continue
            }
        }
    }
    [pscustomobject]@{ Task = $key; Before = $before; After = $after; Status = $status }
}
if ($failed) { exit 1 }
