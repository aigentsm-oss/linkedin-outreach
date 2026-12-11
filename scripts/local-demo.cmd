@echo off
rem Local demo: fills a throwaway local database with sample data and starts the dashboard on http://127.0.0.1:3100
rem It NEVER uses the live database: DATABASE_URL is forced to a local pglite folder, and the passwords below are local test values.
rem Login password for the demo: local-demo-password-1
cd /d "%~dp0.."
set "DATABASE_URL=pglite:%CD%\.local-demo.pglite"
set "DASHBOARD_PASSWORD=local-demo-password-1"
set "SESSION_SECRET=local-demo-session-secret-0000000001"
set "FLEET_TOKEN=local-demo-fleet-token-00000000000001"
set NEXT_TELEMETRY_DISABLED=1
if not exist ".local-demo.pglite" (
  echo Seeding demo data...
  node scripts\seed-demo.mjs || exit /b 1
)
cd dashboard
echo Demo dashboard: http://127.0.0.1:3100  (password: local-demo-password-1)
node node_modules\next\dist\bin\next dev -p 3100
