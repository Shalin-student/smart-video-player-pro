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
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo That did not work. Check your internet connection and open this file again.
    pause
    exit /b 1
  )
)

echo Getting the app ready...
call npx vite build --logLevel warn
if errorlevel 1 (
  echo That did not work. Please send a photo of this window.
  pause
  exit /b 1
)

echo.
echo The app opens in your browser: http://localhost:5300
echo Use Chrome or Edge, and keep this window open while you study.
call npm run preview -- --port 5300 --open
echo.
echo The app has stopped. If port 5300 is "already in use", the app is open in another window.
pause
