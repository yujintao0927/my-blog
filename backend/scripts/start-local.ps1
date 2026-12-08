param(
    [string]$PublicOrigin = 'http://127.0.0.1:3173',
    [ValidateRange(1024, 65535)] [int]$Port = 8080,
    [string]$Container = 'mysql-dev',
    [string]$ServicesFile = (Join-Path $env:USERPROFILE '.codex/local-services.toml'),
    [switch]$InitializeAdministrator,
    [switch]$InitializeOnly
)
$ErrorActionPreference = 'Stop'
if ($InitializeOnly -and -not $InitializeAdministrator) { throw 'InitializeOnly requires InitializeAdministrator' }
$origin = [Uri]$PublicOrigin
if ($origin.Scheme -notin @('http', 'https') -or $origin.AbsolutePath -ne '/' -or $origin.Query -or $origin.Fragment -or $origin.UserInfo -or $PublicOrigin.EndsWith('/')) { throw 'PublicOrigin must be an exact browser origin without a trailing slash' }
$backendRoot = Split-Path $PSScriptRoot -Parent
$jar = Join-Path $backendRoot 'server/target/server-0.1.0-SNAPSHOT.jar'
if (-not (Test-Path -LiteralPath $jar)) { throw 'Build and verify first using backend/scripts/local-mysql.ps1' }
$java = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin/java.exe' } else { (Get-Command java.exe).Source }
$settings = @{}
foreach ($line in [IO.File]::ReadAllLines($ServicesFile)) {
    if ($line -match '^\s*(host|port|username|password)\s*=\s*(.+?)\s*$') {
        $key = $Matches[1]; $value = $Matches[2]
        if ($value.StartsWith('"')) { $settings[$key] = ConvertFrom-Json $value }
        elseif ($value.StartsWith("'")) { $settings[$key] = $value.Trim("'") }
        else { $settings[$key] = $value }
    }
}
foreach ($key in 'host', 'port', 'username', 'password') { if (-not $settings.ContainsKey($key)) { throw ('Missing controlled MySQL key: ' + $key) } }
$previousPassword = [Environment]::GetEnvironmentVariable('MYSQL_PWD', 'Process')
try {
    $env:MYSQL_PWD = $settings['password']
    'CREATE DATABASE IF NOT EXISTS my_blog_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;' |
        docker exec -i -e MYSQL_PWD $Container mysql ('--user=' + $settings['username']) --batch
    if ($LASTEXITCODE -ne 0) { throw 'Local development database preparation failed' }
} finally { [Environment]::SetEnvironmentVariable('MYSQL_PWD', $previousPassword, 'Process') }
$developmentRoot = Join-Path $backendRoot '.local/development'
New-Item -ItemType Directory -Path $developmentRoot -Force | Out-Null
$env:BLOG_DB_URL = 'jdbc:mysql://' + $settings['host'] + ':' + $settings['port'] + '/my_blog_dev?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC'
$env:BLOG_DB_USERNAME = $settings['username']; $env:BLOG_DB_PASSWORD = $settings['password']
Remove-Item Env:BLOG_TEST_DB_URL -ErrorAction SilentlyContinue
$env:BLOG_DATA_DIR = Join-Path $developmentRoot 'runtime'
$env:BLOG_BACKUP_DIR = Join-Path $developmentRoot 'backups'
$env:BLOG_PUBLIC_ORIGIN = $PublicOrigin

function Invoke-LocalJava([string[]]$JavaArguments) {
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & $java @JavaArguments 2>&1 | ForEach-Object { Write-Output $_.ToString() }
        $javaExitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previousPreference }
    if ($javaExitCode -ne 0) { throw ('Java exited with code ' + $javaExitCode) }
}
if ($InitializeAdministrator) {
    $credentialFile = Join-Path $developmentRoot 'admin-credentials.json'
    if (Test-Path -LiteralPath $credentialFile) {
        $credentials = Get-Content -Raw -LiteralPath $credentialFile | ConvertFrom-Json
    } else {
        $entropy = New-Object byte[] 32
        $random = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $random.GetBytes($entropy) } finally { $random.Dispose() }
        $credentials = [pscustomobject]@{ username = 'admin'; password = [Convert]::ToBase64String($entropy) }
    }
    $env:BLOG_ADMIN_USERNAME = $credentials.username; $env:BLOG_ADMIN_PASSWORD = $credentials.password
    try { Invoke-LocalJava -JavaArguments @('-jar', $jar, '--blog.admin-command=init') }
    finally { Remove-Item Env:BLOG_ADMIN_PASSWORD -ErrorAction SilentlyContinue }
    if (-not (Test-Path -LiteralPath $credentialFile)) {
        $credentials | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath $credentialFile
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        $acl = Get-Acl -LiteralPath $credentialFile
        $acl.SetAccessRuleProtection($true, $false)
        $acl.SetAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')))
        Set-Acl -LiteralPath $credentialFile -AclObject $acl
    }
    Write-Output ('Local administrator initialized; credentials are in ' + $credentialFile)
    if ($InitializeOnly) { return }
}
Write-Output ('Starting local backend at http://127.0.0.1:' + $Port + '; allowed browser origin ' + $PublicOrigin)
$binaryRoot = Join-Path $developmentRoot 'bin'
New-Item -ItemType Directory -Path $binaryRoot -Force | Out-Null
$runtimeJar = Join-Path $binaryRoot ('server-' + [guid]::NewGuid().ToString('N') + '.jar')
Copy-Item -LiteralPath $jar -Destination $runtimeJar
try { Invoke-LocalJava -JavaArguments @('-jar', $runtimeJar, ('--server.port=' + $Port)) }
finally { if (Test-Path -LiteralPath $runtimeJar) { Remove-Item -LiteralPath $runtimeJar -Force } }
