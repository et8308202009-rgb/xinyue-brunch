@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================
echo   Sync this PC with GitHub (latest version)
echo ==========================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sync-from-github.ps1"
echo.
pause
