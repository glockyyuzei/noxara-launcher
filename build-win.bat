@echo off
cd /d "%~dp0"
rem Builds everything first, so the installer never contains old code.
call npm run build || exit /b 1
call node_modules\.bin\electron-builder.cmd --win --x64 --publish never %*
