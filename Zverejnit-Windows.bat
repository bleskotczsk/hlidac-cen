@echo off
title HlidacCen na internetu
cd /d "%~dp0"
if not exist "scripts\doma.js" goto nerozbaleno
where node >nul 2>nul
if errorlevel 1 goto chybi
node "scripts\doma.js" verejne
pause
exit /b
:nerozbaleno
echo.
echo  Nejdriv slozku rozbalte: pravym tlacitkem na ZIP a Extrahovat vse. Pak spustte tento soubor znovu.
echo.
pause
exit /b
:chybi
echo.
echo  Nejdriv nainstalujte Node.js, otevru vam stranku. Zvolte verzi LTS.
echo  Po instalaci spustte tento soubor znovu.
echo.
start "" "https://nodejs.org"
pause
