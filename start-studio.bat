@echo off
rem Starts Thermal Grain Studio at http://localhost:3000 and opens it in your browser.
rem Double-click this file each time you want the prototype. Close the window to stop it.
cd /d "%~dp0web"
if not exist node_modules (
  echo Installing dependencies first, this takes a minute...
  call npm install
)
start "" http://localhost:3000
call npm run dev -- -p 3000
