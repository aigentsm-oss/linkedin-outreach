# Installs the six li-fleet-* skills into your Claude skills folder, with absolute paths to THIS repo.
# Safe to re-run (it overwrites only the li-fleet-* folders). It never touches your core li-* skills.
#
#   powershell -ExecutionPolicy Bypass -File fleet\install-skills.ps1
#   powershell -ExecutionPolicy Bypass -File fleet\install-skills.ps1 -Target C:\some\other\skills
param([string]$Target = (Join-Path $env:USERPROFILE ".claude\skills"))

$ErrorActionPreference = "Stop"
$repo = ((Resolve-Path (Join-Path $PSScriptRoot "..")).Path) -replace "\\", "/"
$bt = [char]96
$installed = @()

foreach ($d in Get-ChildItem (Join-Path $PSScriptRoot "..\skills") -Directory -Filter "li-fleet-*") {
  $text = Get-Content (Join-Path $d.FullName "SKILL.md") -Raw -Encoding UTF8
  # The skills are written relative to the repo root; an installed skill runs from anywhere.
  $text = $text.Replace("python fleet/fleet.py", "python `"$repo/fleet/fleet.py`"")
  $text = $text.Replace(".fleet-work/", "$repo/.fleet-work/")
  $text = $text.Replace("${bt}skills/li-", "$bt$repo/skills/li-")
  $text = $text.Replace("${bt}templates/", "$bt$repo/templates/")
  $text = $text.Replace("${bt}README.md${bt}", "$bt$repo/README.md$bt")
  $dest = Join-Path $Target $d.Name
  New-Item -ItemType Directory -Force $dest | Out-Null
  [IO.File]::WriteAllText((Join-Path $dest "SKILL.md"), $text, (New-Object Text.UTF8Encoding($false)))
  $installed += $d.Name
}

Write-Output "Installed $($installed.Count) skills into $Target"
$installed | ForEach-Object { Write-Output "  /$_" }
Write-Output "Repo used for fleet.py, the humanizer and the dashboard: $repo"
Write-Output "Restart Claude Code (or start a new session) so the skills are picked up."
