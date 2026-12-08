param(
    [string]$PublicOrigin = 'http://127.0.0.1:3000',
    [ValidateRange(1024, 65535)] [int]$Port = 8080,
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
$repositoryRoot = Split-Path $backendRoot -Parent
$developmentRoot = Join-Path $backendRoot '.local/development'
if (-not (Test-Path -LiteralPath (Join-Path $developmentRoot 'backend.properties'))) {
    throw 'Run backend/scripts/init-local-config.ps1 first and prepare my_blog_dev in MySQL.'
}
Set-Location -LiteralPath $repositoryRoot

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
    try { Invoke-LocalJava -JavaArguments @('-jar', $jar, '--spring.profiles.active=local', '--blog.admin-command=init', '--blog.jobs.enabled=false', '--blog.content.scheduler-enabled=false', ('--blog.public-origin=' + $PublicOrigin)) }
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
try { Invoke-LocalJava -JavaArguments @('-jar', $runtimeJar, '--spring.profiles.active=local', ('--server.port=' + $Port), ('--blog.public-origin=' + $PublicOrigin)) }
finally { if (Test-Path -LiteralPath $runtimeJar) { Remove-Item -LiteralPath $runtimeJar -Force } }
