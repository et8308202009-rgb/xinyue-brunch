@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo ============================================
echo  DSH handoff export
echo  (sessions + storages + skills + workspace)
echo ============================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0export-dsh-session.ps1"
echo.
echo Done. The ZIP is on your Desktop.
pause
