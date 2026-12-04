@echo off
setlocal
set "JDK21=%USERPROFILE%\.local\tools\jdk21"
set "MVNDIR=%USERPROFILE%\.local\tools\maven"

if exist "%JDK21%\bin\java.exe" (
    set "JAVA_HOME=%JDK21%"
    set "PATH=%JDK21%\bin;%PATH%"
)
if exist "%MVNDIR%\bin\mvn.cmd" (
    set "PATH=%MVNDIR%\bin;%PATH%"
)

cd /d "%~dp0backend"
echo Starting XR + AI Badminton Smart Coach Java 21 Backend on http://localhost:8080 ...
call mvn.cmd spring-boot:run
if errorlevel 1 (
    echo Failed to start via Maven. Trying prebuilt JAR...
    java -jar target\badminton-smart-coach-1.0.0.jar
)
endlocal
