# Derived from Herdr. Modified by the Synth Mux project in 2026.
# SPDX-License-Identifier: Apache-2.0
# Builds this checkout and installs it for the current Windows user.
function Install-SynthMuxFiles($Binary, $Icon, $Destination) {
    $ErrorActionPreference = "Stop"
    $Destination = [IO.Path]::GetFullPath($Destination)
    $stage = "$Destination.install-$([guid]::NewGuid().ToString('N'))"
    $backup = "$Destination.old-$([guid]::NewGuid().ToString('N'))"
    $installed = $false
    try {
        New-Item -ItemType Directory -Path $stage -Force | Out-Null
        Copy-Item -LiteralPath $Binary -Destination "$stage\synth-mux.exe"
        Copy-Item -LiteralPath $Icon -Destination "$stage\synth-mux.svg"
        Copy-Item -LiteralPath "$PSScriptRoot\..\distribution\uninstall.ps1" -Destination $stage
        # Renaming the folder leaves an already running app alive.
        if (Test-Path -LiteralPath $Destination) {
            Rename-Item -LiteralPath $Destination -NewName (Split-Path $backup -Leaf)
        }
        try {
            Rename-Item -LiteralPath $stage -NewName (Split-Path $Destination -Leaf)
        } catch {
            $installError = $_
            if (Test-Path -LiteralPath $backup) {
                try {
                    Rename-Item -LiteralPath $backup -NewName (Split-Path $Destination -Leaf)
                } catch {
                    throw "Installation failed: $installError. Could not restore the previous build at ${backup}: $_"
                }
            }
            throw $installError
        }
        $installed = $true
    } finally {
        if (Test-Path -LiteralPath $stage) {
            Remove-Item -LiteralPath $stage -Recurse -Force
        }
        if ($installed -and (Test-Path -LiteralPath $backup)) {
            try { Remove-Item -LiteralPath $backup -Recurse -Force }
            catch { Write-Warning "Previous build remains at $backup. Remove it after quitting Synth Mux." }
        }
    }
}

# Dot-sourcing exposes only the file operation for isolated installer tests.
if ($MyInvocation.InvocationName -eq '.') { return }
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\..\distribution\uninstall.ps1"
if ($env:OS -ne "Windows_NT") { throw "This installer requires Windows." }

Push-Location "$PSScriptRoot\.."
try {
    cargo build --release --locked --target-dir target
    if ($LASTEXITCODE) { throw "Synth Mux build failed (exit $LASTEXITCODE)." }
    $dir = Join-Path $env:LOCALAPPDATA "Programs\synth-mux"
    Install-SynthMuxFiles "target\release\synth-mux.exe" "assets\icons\synth-mux.svg" $dir
    $version = cargo pkgid --locked -p synth-mux
    if ($LASTEXITCODE) { throw "Could not read Synth Mux's package version (exit $LASTEXITCODE)." }
} finally {
    Pop-Location
}

$menu = Join-Path ([Environment]::GetFolderPath("Programs")) "Synth Mux.lnk"
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($menu)
$link.TargetPath = Join-Path $dir "synth-mux.exe"
$link.WorkingDirectory = $env:USERPROFILE
$link.Description = "Terminals and coding agents that keep running"
$link.Save()

# Keep literal %VARIABLES% and the existing registry value type in PATH.
$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Environment", $true)
try {
    $raw = [string]$key.GetValue("Path", "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    $listed = $raw -split ";" | Where-Object { $_.Trim().TrimEnd("\") -ieq $dir.TrimEnd("\") }
    if (-not $listed) {
        $kind = if ($key.GetValueNames() -contains "Path") { $key.GetValueKind("Path") } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
        $key.SetValue("Path", $(if ($raw) { "$($raw.TrimEnd(';'));$dir" } else { $dir }), $kind)
        [Environment]::SetEnvironmentVariable("SYNTH_MUX_INSTALLING", "1", "User")
        [Environment]::SetEnvironmentVariable("SYNTH_MUX_INSTALLING", $null, "User")
    }
} finally {
    $key.Close()
}
if (($env:Path -split ";") -notcontains $dir) { $env:Path += ";$dir" }
Register-SynthMuxUninstall $dir ($version -replace '^.*#(?:.*@)?', '')
Write-Host "Installed synth-mux. Quit and reopen Synth Mux to use the new build."
