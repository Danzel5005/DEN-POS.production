@echo off
rem Rilis versi baru DEN POS. Panduan: UPDATER.md
title Rilis DEN POS
cd /d "%~dp0"
node scripts\release.mjs
if errorlevel 1 goto selesai
start "" "https://github.com/Danzel5005/DEN-POS.production/actions"
:selesai
echo.
pause
