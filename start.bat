@echo off
rem Double-click this file to open the app on this computer.
title Smart Video Player Pro
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Install it from https://nodejs.org and open this file again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First start: getting the parts of the app. This takes a minute or two.
  call npm install
  if errorlevel 1 (
    echo That did not work. Check your internet connection and open this file again.
    pause
    exit /b 1
  )
)

echo.
echo The app opens in your browser. Use Chrome or Edge, and keep this window open.
echo Address: http://localhost:5300
call npm run dev -- --port 5300 --open
pause
