@echo off
rem Starts Fleet Control at http://localhost:3000 (does not need npx on PATH).
rem Double-click this file, or run it from PowerShell. Close the window to stop the dashboard.
cd /d "%~dp0..\dashboard"
set NEXT_TELEMETRY_DISABLED=1
if not exist ".next" (
  echo First run: building the dashboard...
  "C:\Program Files\nodejs\node.exe" node_modules\next\dist\bin\next build
)
echo Fleet Control: http://localhost:3000
"C:\Program Files\nodejs\node.exe" node_modules\next\dist\bin\next start -p 3000
pause
