# edge-master.ps1 - Lanceur du kiosque Edge sur les PC MASTER des tables (TABLExx-1)
#
# ROLE
#   Dernier maillon local de la chaine d'affichage d'une table : c'est lui, et lui
#   seul, qui decide quelle URL Edge affiche. Deploye sur le poste sous le nom
#   C:\INVADER\SCRIPTS\edge.ps1
#   ATTENTION : C:\INVADER\SCRIPTS n'est PAS synchronise depuis le serveur (la GPO
#   CopyFilesV2 ne recopie que RETROARCH et WEBSERVER). Toute modification doit
#   donc etre poussee a la main sur les postes concernes.
#
# QUI LE LANCE
#   Demarrage du PC -> ouverture de session automatique de INVADER\rkiosk
#   (GPO "KIOSK", AutoAdminLogon) -> ce script tourne en session interactive,
#   fenetre masquee, et ne s'arrete jamais.
#
# CE QU'IL FAIT
#   1. demarre le serveur web local (php-cgi + nginx) qui sert http://localhost
#   2. clone les deux ecrans (DisplaySwitch /clone)
#   3. lance Edge en kiosque plein ecran sur l'URL calculee
#   4. amorce le cache de l'ancienne interface (menu.php puis game.php)
#   5. boucle a vie : relance Edge s'il meurt, et applique une URL forcee si le
#      back-office en demande une
#
# QUELLE URL EST AFFICHEE
#   Par defaut : le contenu de C:\INVADER\kioskURL.txt, soit l'ancienne interface
#   PHP servie en local (ex. http://localhost?type=table).
#   Si C:\INVADER\forceURL.txt contient une URL, elle prend le dessus dans les 5
#   secondes. Ce fichier est ecrit par le back-office (commande url_edge_server,
#   bouton "Basculer vers interface V2" de la page Gestion du bar).
#   Il est VIDE apres lecture et l'URL forcee n'est gardee qu'en memoire : la
#   bascule dure donc le temps de la session, et un redemarrage du PC ramene le
#   poste sur kioskURL.txt. C'est volontaire, c'est ce que promet le back-office.
#   Le parametre hostname n'est ajoute que s'il manque, avec le bon separateur
#   (? si l'URL n'a pas encore de query string, & sinon) : c'est lui qui dit a
#   l'interface quelle table elle est.
#
# POURQUOI CETTE VERSION EXISTE (correction du 21/08/2026)
#   L'ancienne version lisait kioskURL.txt UNE SEULE FOIS au demarrage et sa
#   boucle de relance reutilisait cette valeur gardee en memoire. Elle ne lisait
#   jamais forceURL.txt. Resultat : le bouton du back-office ecrivait bien l'URL
#   sur le poste et tuait bien Edge, mais la boucle le relancait aussitot sur
#   l'ancienne interface. L'URL forcee etait donc systematiquement ignoree.
#
# PAGE JAMAIS CONSIDEREE COMME CACHEE (ajout du 28/11/2026)
#   Pendant une partie, RetroArch recouvre Edge en plein ecran. Edge calcule
#   alors que sa fenetre est masquee et arrete de dessiner la page. A la sortie
#   du jeu, il arrivait que la page ne soit jamais redessinee : la dalle
#   restait sur un fond d'interface vide, ni texte ni bouton, meme apres le
#   rechargement de page ajoute cote web le 29/10. Les deux options ci-dessous
#   (Chromium, donc valables pour Edge) coupent ce calcul : la page reste
#   vivante sous l'emulateur. Elle est statique pendant la partie, le cout est
#   nul. Prise en compte au prochain demarrage du poste (le script ne relit
#   pas ses variables).
#
# CONTRAINTES
#   PowerShell 5.1, aucun caractere accentue dans ce fichier.

$EdgePath      = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$KioskUrlFile  = "C:\INVADER\kioskURL.txt"
$ForceUrlFile  = "C:\INVADER\forceURL.txt"
$EdgeFlags     = "--edge-kiosk-type=fullscreen --no-first-run --disable-backgrounding-occluded-windows --disable-features=CalculateNativeWinOcclusion"
$TickSeconds   = 5

# Lecture tolerante : fichier absent, vide ou avec retour a la ligne final
function Read-UrlFile {
    param([string]$Path)

    if (-not (Test-Path $Path)) { return "" }
    $raw = Get-Content -Path $Path -Raw -ErrorAction SilentlyContinue
    if ($null -eq $raw) { return "" }
    return $raw.Trim()
}

# L'interface a besoin de savoir quelle table elle est. On n'ajoute le parametre
# que s'il manque : le back-office l'envoie deja dans l'URL forcee.
function Add-HostnameParam {
    param([string]$Url)

    if ([string]::IsNullOrWhiteSpace($Url)) { return $Url }
    if ($Url -match 'hostname=') { return $Url }
    if ($Url.Contains('?')) { return ($Url + '&hostname=' + $env:COMPUTERNAME) }
    return ($Url + '?hostname=' + $env:COMPUTERNAME)
}

# msedge et non *edge* : *edge* attrape aussi MicrosoftEdgeUpdate, ce qui ferait
# croire a la boucle qu'un navigateur tourne alors qu'il n'y a que l'updater.
function Get-EdgeProcess {
    return (Get-Process -Name msedge -ErrorAction SilentlyContinue)
}

function Stop-Edge {
    if (Get-EdgeProcess) {
        Stop-Process -Name msedge -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1
    }
}

function Start-Kiosk {
    param([string]$Url)

    if ([string]::IsNullOrWhiteSpace($Url)) { return }
    Start-Process -FilePath $EdgePath -ArgumentList ("--kiosk " + $Url + " " + $EdgeFlags)
}

# ---------------------------------------------------------------------------
# Demarrage
# ---------------------------------------------------------------------------
Start-Process -FilePath "C:\INVADER\WEBSERVER\PHP\php-cgi.exe" -ArgumentList "-b 127.0.0.1:9000" -WorkingDirectory "C:\INVADER\WEBSERVER\PHP" -NoNewWindow
Start-Process -FilePath "C:\INVADER\WEBSERVER\NGINX\nginx.exe" -WorkingDirectory "C:\INVADER\WEBSERVER\NGINX\" -NoNewWindow

# Un verrou de duplication (jeu web Bar-Man, cf. WebCall.ps1) ne survit pas a un
# redemarrage : aucun jeu ne tourne encore, la dalle partagee revient au slave.
Remove-Item -Path "C:\INVADER\webmirror.lock" -Force -ErrorAction SilentlyContinue

& "C:\Windows\System32\DisplaySwitch.exe" /clone

Start-Sleep -Seconds 5

$CurrentUrl = Add-HostnameParam (Read-UrlFile $KioskUrlFile)
Start-Kiosk $CurrentUrl

# Amorcage du cache de l'ancienne interface. En try/catch : si le serveur local
# n'est pas encore pret, cela ne doit pas empecher la boucle de relance de
# demarrer, sinon le kiosque n'est plus surveille du tout.
Start-Sleep -Seconds 10
foreach ($page in @("menu.php", "game.php")) {
    try {
        Invoke-RestMethod -Uri ("http://" + $env:COMPUTERNAME + "/" + $page) -Method Get -TimeoutSec 30 | Out-Null
    } catch { }
    Start-Sleep -Seconds 10
}

# ---------------------------------------------------------------------------
# Boucle de surveillance : l'URL est RELUE a chaque tour, jamais mise en cache
# ---------------------------------------------------------------------------
while ($true) {

    $forced = Read-UrlFile $ForceUrlFile
    if (-not [string]::IsNullOrWhiteSpace($forced)) {
        $CurrentUrl = Add-HostnameParam $forced
        Clear-Content -Path $ForceUrlFile -ErrorAction SilentlyContinue
        Stop-Edge
    }

    if (-not (Get-EdgeProcess)) {
        Start-Kiosk $CurrentUrl
        Start-Sleep -Seconds 5
    }

    Start-Sleep -Seconds $TickSeconds
}
