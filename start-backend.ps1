# Starts the Java 21 Spring Boot + SQLite JDBC Backend on port 8080
$ErrorActionPreference = "Stop"
$jdk21 = "$env:USERPROFILE\.local\tools\jdk21"
$mvnDir = "$env:USERPROFILE\.local\tools\maven"

if (Test-Path "$jdk21\bin\java.exe") {
    $env:JAVA_HOME = $jdk21
    $env:Path = "$jdk21\bin;$env:Path"
}
if (Test-Path "$mvnDir\bin\mvn.cmd") {
    $env:Path = "$mvnDir\bin;$env:Path"
}

Set-Location "$PSScriptRoot\backend"
Write-Host "Starting XR + AI Badminton Smart Coach Java Backend on http://0.0.0.0:8080 ..." -ForegroundColor Green
mvn spring-boot:run
