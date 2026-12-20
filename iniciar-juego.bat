@echo off
rem Wine Arcade - inicia servidor local + navegador en modo totem (sin internet)
title Wine Arcade
cd /d "%~dp0"

if not exist "dist\index.html" (
  echo Falta la carpeta dist. Ejecuta primero: npm run build
  pause
  exit /b 1
)

where node >nul 2>nul
if %errorlevel%==0 (
  start "WineArcadeServer" /min cmd /c "node scripts\serve-dist.mjs --port 4173"
) else (
  start "WineArcadeServer" /min cmd /c "python -m http.server 4173 --bind 127.0.0.1 --directory dist"
)

timeout /t 2 /nobreak >nul

set "URL=http://127.0.0.1:4173/"
set "ARGS=--kiosk --app=%URL% --autoplay-policy=no-user-gesture-required --no-first-run --no-default-browser-check --disable-session-crashed-bubble"

if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" %ARGS%
) else if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" %ARGS%
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
  start "" "%LocalAppData%\Google\Chrome\Application\chrome.exe" %ARGS%
) else if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" %ARGS%
) else if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" %ARGS%
) else (
  start "" "%URL%"
)
exit /b 0
