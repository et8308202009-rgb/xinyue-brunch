@echo off
chcp 65001 >nul
title 昕悅派車 Worker 一鍵部署
echo ============================================
echo   昕悅 / 創峰  派車 Worker 一鍵部署
echo   第一次會開啟瀏覽器請你登入 Cloudflare
echo ============================================
echo.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
echo.
pause
