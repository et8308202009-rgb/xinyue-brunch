@echo off
chcp 65001 >nul
title 修正 www 轉址（Vercel）
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0vercel-www-redirect.ps1"
echo.
pause
