@echo off
title HlidacCen - nastaveni
cd /d "%~dp0"
if not exist "scripts\doma.js" goto nerozbaleno
where node >nul 2>nul
if errorlevel 1 goto chybi
node "scripts\doma.js" nastaveni
if errorlevel 1 pause
exit /b
:nerozbaleno
echo.
echo  Nejdriv slozku rozbalte: pravym tlacitkem na ZIP a Extrahovat vse. Pak spustte tento soubor znovu.
echo.
pause
exit /b
:chybi
echo.
echo  Nejdriv spustte Spustit-Windows.bat, poradi vam s instalaci Node.js.
echo.
pause
