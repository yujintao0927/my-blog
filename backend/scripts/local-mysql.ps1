param(
    [ValidatePattern('^my_blog_(dev|test_[a-z0-9_]+)$')]
    [string]$Database = 'my_blog_dev',
    [string]$Container = 'mysql-dev',
    [string]$ServicesFile = (Join-Path $env:USERPROFILE '.codex/local-services.toml'),
    [string]$MavenPath,
    [string[]]$MavenArguments = @('verify'),
    [switch]$PrepareOnly
)

$ErrorActionPreference = 'Stop'
$values = @{}
foreach ($line in [IO.File]::ReadAllLines($ServicesFile)) {
    if ($line -match '^\s*(host|port|username|password)\s*=\s*(.+?)\s*$') {
        $key = $Matches[1]
        $value = $Matches[2]
        if ($value.StartsWith('"')) { $values[$key] = ConvertFrom-Json $value }
        elseif ($value.StartsWith("'")) { $values[$key] = $value.Trim("'") }
        else { $values[$key] = $value }
    }
}
foreach ($required in 'host', 'port', 'username', 'password') {
    if (-not $values.ContainsKey($required)) { throw ('Missing local MySQL configuration key: ' + $required) }
}

$previousPassword = [Environment]::GetEnvironmentVariable('MYSQL_PWD', 'Process')
try {
    $env:MYSQL_PWD = $values['password']
    ('CREATE DATABASE IF NOT EXISTS ' + $Database + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;') |
        docker exec -i -e MYSQL_PWD $Container mysql ('--user=' + $values['username']) --batch
    if ($LASTEXITCODE -ne 0) { throw 'Local MySQL database preparation failed' }
} finally {
    [Environment]::SetEnvironmentVariable('MYSQL_PWD', $previousPassword, 'Process')
}

# Values stay in this process and children; never echo credentials or put them in CLI arguments.
$env:BLOG_DB_URL = 'jdbc:mysql://' + $values['host'] + ':' + $values['port'] + '/' + $Database + '?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC'
$env:BLOG_TEST_DB_URL = $env:BLOG_DB_URL
$env:BLOG_DB_USERNAME = $values['username']
$env:BLOG_DB_PASSWORD = $values['password']
$localRoot = Join-Path (Split-Path $PSScriptRoot -Parent) ('.local/' + $Database)
$env:BLOG_DATA_DIR = Join-Path $localRoot 'runtime'
$env:BLOG_BACKUP_DIR = Join-Path $localRoot 'backups'
$env:BLOG_PUBLIC_ORIGIN = 'http://127.0.0.1:8080'
Write-Output ('Prepared local database ' + $Database + '; runtime and backup roots are isolated.')
if ($PrepareOnly) { return }

if (-not $MavenPath) {
    $mavenCommand = Get-Command mvn.cmd -ErrorAction SilentlyContinue
    if ($mavenCommand) { $MavenPath = $mavenCommand.Source }
    else {
        $wrapperRoot = Join-Path $env:USERPROFILE '.m2/wrapper/dists'
        $MavenPath = rg --files $wrapperRoot -g mvn.cmd | Sort-Object -Descending | Select-Object -First 1
    }
}
if (-not $MavenPath -or -not (Test-Path -LiteralPath $MavenPath)) { throw 'Maven not found; pass -MavenPath to a local Maven installation.' }
& $MavenPath -f (Join-Path (Split-Path $PSScriptRoot -Parent) 'server/pom.xml') @MavenArguments
if ($LASTEXITCODE -ne 0) { throw ('Maven failed with exit code ' + $LASTEXITCODE) }
