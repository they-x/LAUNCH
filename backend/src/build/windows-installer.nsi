; Setup of one pack's launcher: a dark window with the pack's picture, three screens, no administrator rights.
; The folder names are part of the update protocol of installed launchers. Do not rename them.
Unicode true
ManifestDPIAware true
ManifestSupportedOS all
RequestExecutionLevel user
CRCCheck force
SetCompressor /SOLID lzma
SetCompressorDictSize 32

!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "WinMessages.nsh"
!include "x64.nsh"

!define PACK_ROOT "$LOCALAPPDATA\Programs\PackPanel\${PACK_ID}"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PackPanel-${PACK_ID}"
!define SETTINGS_KEY "Software\PackPanel\Setup\${PACK_ID}"
!define BACK "111113"
!define TEXT "F5F5F7"
!define SOFT "A3A3AD"

Name "${PACK_TITLE}"
OutFile "PackPanelInstaller.exe"
InstallDir "${PACK_ROOT}"
Icon "launcher.ico"
UninstallIcon "launcher.ico"
BrandingText " "
XPStyle on
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true
VIProductVersion "${PACK_VERSION}.0"
VIAddVersionKey "ProductName" "${PACK_TITLE}"
VIAddVersionKey "FileDescription" "${PACK_TITLE}"
VIAddVersionKey "FileVersion" "${PACK_VERSION}"
VIAddVersionKey "ProductVersion" "${PACK_VERSION}"
VIAddVersionKey "CompanyName" "LAUNCH"
VIAddVersionKey "LegalCopyright" "LAUNCH"

ReserveFile /plugin nsDialogs.dll
ReserveFile /plugin System.dll
ReserveFile "panel-100.bmp"
ReserveFile "panel-125.bmp"
ReserveFile "panel-150.bmp"
ReserveFile "panel-200.bmp"

LoadLanguageFile "${NSISDIR}\Contrib\Language files\English.nlf"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\French.nlf"

!macro Text name english french
  LangString ${name} ${LANG_ENGLISH} "${english}"
  LangString ${name} ${LANG_FRENCH} "${french}"
!macroend
!insertmacro Text WindowTitle "Install ${PACK_TITLE}" "Installer ${PACK_TITLE}"
!insertmacro Text un.WindowTitle "Uninstall ${PACK_TITLE}" "Désinstaller ${PACK_TITLE}"
!insertmacro Text WelcomeText "The launcher prepares Java, Minecraft and the mods, then follows every update on its own." "Le launcher prépare Java, Minecraft et les mods, puis suit chaque mise à jour tout seul."
!insertmacro Text WelcomeNote "About ${PACK_SIZE} MB. No administrator rights needed." "Environ ${PACK_SIZE} Mo. Aucun droit administrateur demandé."
!insertmacro Text DesktopChoice "Add a shortcut to the desktop" "Ajouter un raccourci sur le Bureau"
!insertmacro Text InstallButton "Install" "Installer"
!insertmacro Text UpdateButton "Update" "Mettre à jour"
!insertmacro Text CancelButton "Cancel" "Annuler"
!insertmacro Text CloseButton "Close" "Fermer"
!insertmacro Text OpenButton "Play" "Jouer"
!insertmacro Text RemoveButton "Uninstall" "Désinstaller"
!insertmacro Text WorkTitle "Installing…" "Installation en cours…"
!insertmacro Text WorkText "This takes less than a minute." "Moins d’une minute, en général."
!insertmacro Text un.WorkTitle "Uninstalling…" "Désinstallation en cours…"
!insertmacro Text un.WorkText "Only a few seconds." "Quelques secondes."
!insertmacro Text DoneTitle "Ready to play" "C’est prêt"
!insertmacro Text DoneText "${PACK_TITLE} is installed. You will find it in the Start menu." "${PACK_TITLE} est installé. Tu le retrouves dans le menu Démarrer."
!insertmacro Text DoneDesktop "${PACK_TITLE} is installed. You will find it on the desktop and in the Start menu." "${PACK_TITLE} est installé. Tu le retrouves sur le Bureau et dans le menu Démarrer."
!insertmacro Text RemoveTitle "Uninstall?" "Désinstaller ?"
!insertmacro Text RemoveText "The launcher and its shortcuts will be removed. Your worlds, screenshots and settings stay on this computer." "Le launcher et ses raccourcis seront retirés. Tes mondes, captures d’écran et réglages restent sur cet ordinateur."
!insertmacro Text RemovedTitle "All done" "C’est fait"
!insertmacro Text RemovedText "The launcher has been removed. Your game files are still here:" "Le launcher est retiré. Tes fichiers de jeu sont toujours là :"
!insertmacro Text WrongArch "This launcher requires 64-bit Windows." "Ce launcher nécessite Windows 64 bits."
!insertmacro Text LaunchOpen "The launcher is open. Close it, then try again." "Le launcher est ouvert. Ferme-le, puis réessaie."
!insertmacro Text InstallFailed "Setup could not install the launcher. Check the free space on your disk, then try again." "L’installation du launcher a échoué. Vérifie l’espace libre sur ton disque, puis réessaie."
!insertmacro Text SetupBusy "Another installer or uninstaller for this pack is already running." "Un autre installateur ou désinstallateur de ce pack est déjà ouvert."

Var Dpi
Var Page
Var TitleFont
Var TextFont
Var PanelImage
Var DesktopBox
Var WantDesktop
Var Updating
Var X
Var Y
Var W
Var H

!macro AcquireSetupLock
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "Local\PackPanel-Setup-${PACK_ID}") p .r0 ?e'
  Pop $1
  ${If} $0 == 0
  ${OrIf} $1 == 183
    MessageBox MB_ICONSTOP "$(SetupBusy)" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
!macroend

; Sizes are written for a normal display, then scaled to this one.
!macro Rect x y w h
  IntOp $X ${x} * $Dpi
  IntOp $X $X / 96
  IntOp $Y ${y} * $Dpi
  IntOp $Y $Y / 96
  IntOp $W ${w} * $Dpi
  IntOp $W $W / 96
  IntOp $H ${h} * $Dpi
  IntOp $H $H / 96
!macroend
!macro Move handle x y w h
  !insertmacro Rect ${x} ${y} ${w} ${h}
  System::Call 'user32::SetWindowPos(p ${handle}, p 0, i $X, i $Y, i $W, i $H, i 0x14)'
!macroend
!macro DarkButton handle
  System::Call 'uxtheme::#133(p ${handle}, i 1)'
  System::Call 'uxtheme::SetWindowTheme(p ${handle}, w "DarkMode_Explorer", p 0)'
  ; The corners take the colour of the window.
  SetCtlColors ${handle} "${TEXT}" "${BACK}"
  SendMessage ${handle} ${WM_SETFONT} $TextFont 1
!macroend
!macro Label y h text color font
  !insertmacro Rect 36 ${y} 350 ${h}
  ${NSD_CreateLabel} $X $Y $W $H "${text}"
  Pop $0
  ; 0x80: « & » is a normal character.
  ${NSD_AddStyle} $0 0x80
  SetCtlColors $0 "${color}" "${BACK}"
  SendMessage $0 ${WM_SETFONT} ${font} 1
!macroend

!macro Interface un
Function ${un}GuiInit
  System::Call 'user32::GetDC(p 0) p .r0'
  System::Call 'gdi32::GetDeviceCaps(p r0, i 88) i .r1'
  System::Call 'user32::ReleaseDC(p 0, p r0)'
  StrCpy $Dpi $1
  ${If} $Dpi < 96
    StrCpy $Dpi 96
  ${EndIf}
  CreateFont $TitleFont "Segoe UI Semibold" 19 600
  CreateFont $TextFont "Segoe UI" 10 400

  ; Dark title bar and buttons. Older versions of Windows ignore these calls.
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
  System::Call 'uxtheme::#135(i 2)'
  System::Call 'uxtheme::#133(p $HWNDPARENT, i 1)'
  SetCtlColors $HWNDPARENT "${TEXT}" "${BACK}"

  ; Window size: the frame is measured, then the inside becomes 680 × 420.
  System::Call '*(i, i, i, i) p .r9'
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i .r0, i .r1, i .r2, i .r3)'
  System::Call 'user32::GetClientRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i, i, i .r4, i .r5)'
  System::Free $9
  !insertmacro Rect 0 0 680 420
  IntOp $6 $2 - $0
  IntOp $6 $6 - $4
  IntOp $6 $6 + $W
  IntOp $7 $3 - $1
  IntOp $7 $7 - $5
  IntOp $7 $7 + $H
  System::Call 'user32::GetSystemMetrics(i 0) i .r2'
  System::Call 'user32::GetSystemMetrics(i 1) i .r3'
  IntOp $2 $2 - $6
  IntOp $2 $2 / 2
  IntOp $3 $3 - $7
  IntOp $3 $3 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r2, i r3, i r6, i r7, i 0x14)'

  ; The standard frame is hidden, only the page and the buttons stay.
  !insertmacro KeepItems $HWNDPARENT "$1 == 1" "$1 == 2" "$1 == 1018"
  GetDlgItem $0 $HWNDPARENT 1018
  !insertmacro Move $0 260 0 420 346
  GetDlgItem $0 $HWNDPARENT 1
  !insertmacro Move $0 516 364 132 34
  !insertmacro DarkButton $0
  GetDlgItem $0 $HWNDPARENT 2
  !insertmacro Move $0 398 364 108 34
  !insertmacro DarkButton $0

  ; The picture on the left stays from the first screen to the last.
  InitPluginsDir
  ${If} $Dpi < 108
    File "/oname=$PLUGINSDIR\panel.bmp" "panel-100.bmp"
  ${ElseIf} $Dpi < 132
    File "/oname=$PLUGINSDIR\panel.bmp" "panel-125.bmp"
  ${ElseIf} $Dpi < 168
    File "/oname=$PLUGINSDIR\panel.bmp" "panel-150.bmp"
  ${Else}
    File "/oname=$PLUGINSDIR\panel.bmp" "panel-200.bmp"
  ${EndIf}
  !insertmacro Rect 0 0 260 420
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\panel.bmp", i 0, i $W, i $H, i 0x10) p .s'
  Pop $PanelImage
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5000000E, i 0, i 0, i $W, i $H, p $HWNDPARENT, p 0, p 0, p 0) p .r0'
  SendMessage $0 ${STM_SETIMAGE} 0 $PanelImage
FunctionEnd

Function ${un}WorkShow
  FindWindow $Page "#32770" "" $HWNDPARENT
  SetCtlColors $Page "${TEXT}" "${BACK}"
  !insertmacro KeepItems $Page "$1 == 1004" "$1 == 1004" "$1 == 1004"
  !insertmacro WorkLabel 112 40 "$(${un}WorkTitle)" "${TEXT}" $TitleFont
  !insertmacro WorkLabel 158 26 "$(${un}WorkText)" "${SOFT}" $TextFont
  GetDlgItem $0 $Page 1004
  !insertmacro Move $0 36 206 348 6
  ; Without the system theme the bar takes the pack's colour.
  System::Call 'uxtheme::SetWindowTheme(p r0, w " ", w " ")'
  System::Call 'user32::GetWindowLong(p r0, i -20) i .r1'
  IntOp $1 $1 & 0xFFFDFEFF
  System::Call 'user32::SetWindowLong(p r0, i -20, i r1)'
  System::Call 'user32::GetWindowLong(p r0, i -16) i .r1'
  IntOp $1 $1 & 0xFF7FFFFF
  IntOp $1 $1 | 1
  System::Call 'user32::SetWindowLong(p r0, i -16, i r1)'
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i 0, i 0, i 0x37)'
  SendMessage $0 0x2001 0 0x2E2A2A
  SendMessage $0 0x409 0 ${PACK_ACCENT}
  GetDlgItem $0 $HWNDPARENT 1
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
FunctionEnd
!macroend

; Hides every other control. They also lose their size, since NSIS shows « Back » again on each page.
!macro KeepItems parent first second third
  System::Call 'user32::GetWindow(p ${parent}, i 5) p .r0'
  ${DoWhile} $0 <> 0
    System::Call 'user32::GetDlgCtrlID(p r0) i .r1'
    ${If} ${first}
    ${OrIf} ${second}
    ${OrIf} ${third}
    ${Else}
      System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i 0, i 0, i 0x94)'
    ${EndIf}
    System::Call 'user32::GetWindow(p r0, i 2) p .r0'
  ${Loop}
!macroend
!macro WorkLabel y h text color font
  !insertmacro Rect 36 ${y} 350 ${h}
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "${text}", i 0x50000080, i $X, i $Y, i $W, i $H, p $Page, p 0, p 0, p 0) p .r0'
  SetCtlColors $0 "${color}" "${BACK}"
  SendMessage $0 ${WM_SETFONT} ${font} 1
!macroend
!macro Buttons next cancel
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:${next}"
  ShowWindow $0 ${SW_SHOW}
  EnableWindow $0 1
  GetDlgItem $0 $HWNDPARENT 2
  SendMessage $0 ${WM_SETTEXT} 0 "STR:${cancel}"
  ShowWindow $0 ${SW_SHOW}
  EnableWindow $0 1
!macroend
!macro OpenPage
  nsDialogs::Create 1018
  Pop $Page
  ${If} $Page == error
    Abort
  ${EndIf}
  SetCtlColors $Page "${TEXT}" "${BACK}"
!macroend

!insertmacro Interface ""
!insertmacro Interface "un."

Caption "$(WindowTitle)"
UninstallCaption "$(un.WindowTitle)"
SubCaption 3 " "
SubCaption 4 " "
UninstallSubCaption 1 " "
UninstallSubCaption 2 " "
Page custom Welcome WelcomeLeave " "
Page instfiles "" WorkShow
Page custom Done DoneLeave " "
UninstPage custom un.Remove "" " "
UninstPage instfiles "" un.WorkShow
UninstPage custom un.Removed "" " "

Function Welcome
  !insertmacro OpenPage
  ; A short title sits closer to the text below it.
  System::Call 'user32::GetDC(p 0) p .r1'
  System::Call 'gdi32::SelectObject(p r1, p $TitleFont) p .r2'
  !insertmacro Rect 0 0 350 50
  System::Call '*(i 0, i 0, i $W, i 0) p .r3'
  System::Call 'user32::DrawText(p r1, t "${PACK_TITLE}", i -1, p r3, i 0xC10) i .r4'
  System::Free $3
  System::Call 'gdi32::SelectObject(p r1, p r2)'
  System::Call 'user32::ReleaseDC(p 0, p r1)'
  ${If} $4 > $H
    !insertmacro Label 48 76 "${PACK_TITLE}" "${TEXT}" $TitleFont
  ${Else}
    !insertmacro Label 84 40 "${PACK_TITLE}" "${TEXT}" $TitleFont
  ${EndIf}
  !insertmacro Label 134 66 "$(WelcomeText)" "${SOFT}" $TextFont
  ; The system draws the label of a checkbox in black: only its box shows, the text beside it is clickable.
  !insertmacro Rect 36 226 15 20
  ${NSD_CreateCheckbox} $X $Y $W $H "$(DesktopChoice)"
  Pop $DesktopBox
  SetCtlColors $DesktopBox "${TEXT}" "${BACK}"
  !insertmacro DarkButton $DesktopBox
  SendMessage $DesktopBox ${BM_SETCHECK} $WantDesktop 0
  !insertmacro Rect 62 226 320 22
  ${NSD_CreateLabel} $X $Y $W $H "$(DesktopChoice)"
  Pop $0
  SetCtlColors $0 "${TEXT}" "${BACK}"
  SendMessage $0 ${WM_SETFONT} $TextFont 1
  ${NSD_AddStyle} $0 ${SS_NOTIFY}
  ${NSD_OnClick} $0 ToggleDesktop
  !insertmacro Label 262 40 "$(WelcomeNote)" "${SOFT}" $TextFont
  ${If} $Updating == 1
    !insertmacro Buttons "$(UpdateButton)" "$(CancelButton)"
  ${Else}
    !insertmacro Buttons "$(InstallButton)" "$(CancelButton)"
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function ToggleDesktop
  Pop $0
  SendMessage $DesktopBox ${BM_CLICK} 0 0
FunctionEnd

Function WelcomeLeave
  ${NSD_GetState} $DesktopBox $WantDesktop
FunctionEnd

Function Done
  !insertmacro OpenPage
  !insertmacro Label 112 40 "$(DoneTitle)" "${TEXT}" $TitleFont
  ${If} $WantDesktop == 1
    !insertmacro Label 158 90 "$(DoneDesktop)" "${SOFT}" $TextFont
  ${Else}
    !insertmacro Label 158 90 "$(DoneText)" "${SOFT}" $TextFont
  ${EndIf}
  !insertmacro Buttons "$(OpenButton)" "$(CloseButton)"
  nsDialogs::Show
FunctionEnd

Function DoneLeave
  SetOutPath "$INSTDIR\app"
  Exec '"$INSTDIR\app\PackPanel.exe"'
FunctionEnd

Function un.Remove
  !insertmacro OpenPage
  !insertmacro Label 48 76 "$(RemoveTitle)" "${TEXT}" $TitleFont
  !insertmacro Label 112 110 "$(RemoveText)" "${SOFT}" $TextFont
  !insertmacro Buttons "$(RemoveButton)" "$(CancelButton)"
  nsDialogs::Show
FunctionEnd

Function un.Removed
  !insertmacro OpenPage
  !insertmacro Label 112 40 "$(RemovedTitle)" "${TEXT}" $TitleFont
  !insertmacro Label 158 44 "$(RemovedText)" "${SOFT}" $TextFont
  !insertmacro Label 206 60 "%APPDATA%\packpanel-desktop" "${TEXT}" $TextFont
  !insertmacro Buttons "$(CloseButton)" "$(CancelButton)"
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
  nsDialogs::Show
FunctionEnd

Function .onGUIInit
  Call GuiInit
FunctionEnd
Function un.onGUIInit
  Call un.GuiInit
FunctionEnd

Function .onInit
  SetShellVarContext current
  StrCpy $INSTDIR "${PACK_ROOT}"
  !insertmacro AcquireSetupLock
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(WrongArch)" /SD IDOK
    Abort
  ${EndIf}
  StrCpy $Updating 0
  ${If} ${FileExists} "$INSTDIR\app\PackPanel.exe"
    StrCpy $Updating 1
  ${EndIf}
  ; An update keeps the earlier choice.
  StrCpy $WantDesktop 1
  ClearErrors
  ReadRegDWORD $0 HKCU "${SETTINGS_KEY}" "Desktop"
  ${IfNot} ${Errors}
    StrCpy $WantDesktop $0
  ${EndIf}
FunctionEnd

; Waits until nobody uses the given program. Leaves 1 on the stack when the person gives up.
!macro WaitClosed un
Function ${un}WaitClosed
  Exch $R0
  retry:
  ${If} ${FileExists} "$R0"
    ClearErrors
    FileOpen $R1 "$R0" a
    ${If} ${Errors}
      MessageBox MB_ICONEXCLAMATION|MB_RETRYCANCEL "$(LaunchOpen)" /SD IDCANCEL IDRETRY retry
      StrCpy $R0 1
      Exch $R0
      Return
    ${EndIf}
    FileClose $R1
  ${EndIf}
  StrCpy $R0 0
  Exch $R0
FunctionEnd
!macroend
!insertmacro WaitClosed ""
!insertmacro WaitClosed "un."

; Launchers installed from the older .msi file are replaced. Their game files live elsewhere and stay.
Function RemoveOldPackage
  StrCpy $R2 "$LOCALAPPDATA\PackPanel\Runtime\${PACK_ID}"
  FindFirst $R3 $R4 "$R2\*"
  ${DoWhile} $R4 != ""
    ${If} $R4 != "."
    ${AndIf} $R4 != ".."
      Push "$R2\$R4\app\PackPanel.exe"
      Call WaitClosed
      Pop $0
      ${If} $0 == 1
        FindClose $R3
        SetErrorLevel 1
        Quit
      ${EndIf}
    ${EndIf}
    FindNext $R3 $R4
  ${Loop}
  FindClose $R3
  StrCpy $R5 0
  ${DoWhile} $R5 < 8
    System::Call 'msi::MsiEnumRelatedProducts(t "{${PACK_GUID}}", i 0, i 0, t .r1) i .r0'
    ${If} $0 != 0
      ${ExitDo}
    ${EndIf}
    ExecWait '"$SYSDIR\msiexec.exe" /x $1 /qn /norestart'
    IntOp $R5 $R5 + 1
  ${Loop}
  RMDir /r "$R2"
FunctionEnd

Section
  SetDetailsPrint none
  ; Recover the previous installation if setup was interrupted during replacement.
  ${IfNot} ${FileExists} "$INSTDIR\app\PackPanel.exe"
  ${AndIf} ${FileExists} "$INSTDIR\previous\PackPanel.exe"
    ClearErrors
    Rename "$INSTDIR\previous" "$INSTDIR\app"
    IfErrors failed
  ${EndIf}
  Push "$INSTDIR\app\PackPanel.exe"
  Call WaitClosed
  Pop $0
  ${If} $0 == 1
    SetErrorLevel 1
    Quit
  ${EndIf}
  Call RemoveOldPackage
  RMDir /r "$INSTDIR\incoming"
  ClearErrors
  SetOutPath "$INSTDIR\incoming"
  SetOverwrite on
  File /r "application/*"
  IfErrors failed
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\previous"
  ${If} ${FileExists} "$INSTDIR\app\PackPanel.exe"
    ClearErrors
    Rename "$INSTDIR\app" "$INSTDIR\previous"
    IfErrors failed
  ${EndIf}
  ClearErrors
  Rename "$INSTDIR\incoming" "$INSTDIR\app"
  IfErrors restore
  File "PackPanelStart.exe"
  ; Kept outside the program folder, which updates replace.
  File "launcher.ico"
  IfErrors restoreInstalled
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfErrors restoreInstalled

  ; Shortcuts of an earlier version may carry an older name.
  ReadRegStr $0 HKCU "${SETTINGS_KEY}" "Shortcut"
  ${If} $0 != ""
    Delete "$SMPROGRAMS\$0.lnk"
    Delete "$DESKTOP\$0.lnk"
  ${EndIf}
  Delete "$SMPROGRAMS\PackPanel\${PACK_SLUG}.lnk"
  RMDir "$SMPROGRAMS\PackPanel"
  SetOutPath "$INSTDIR"
  CreateShortCut "$SMPROGRAMS\${PACK_TITLE}.lnk" "$INSTDIR\PackPanelStart.exe" "" "$INSTDIR\launcher.ico"
  ${If} $WantDesktop == 1
    CreateShortCut "$DESKTOP\${PACK_TITLE}.lnk" "$INSTDIR\PackPanelStart.exe" "" "$INSTDIR\launcher.ico"
  ${EndIf}
  WriteRegStr HKCU "${SETTINGS_KEY}" "Shortcut" "${PACK_TITLE}"
  WriteRegDWORD HKCU "${SETTINGS_KEY}" "Desktop" $WantDesktop
  ; Tells Explorer to redraw icons it already knows.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${PACK_TITLE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${PACK_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\launcher.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "LAUNCH"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '$\"$INSTDIR\Uninstall.exe$\" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" ${PACK_KILOBYTES}
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  RMDir /r "$INSTDIR\previous"
  Delete "$INSTDIR\upgrade.pending"
  Delete "$INSTDIR\upgrade.failed"
  Goto done

  restoreInstalled:
    SetOutPath "$INSTDIR"
    RMDir /r "$INSTDIR\app"
  restore:
    ${If} ${FileExists} "$INSTDIR\previous\PackPanel.exe"
      Rename "$INSTDIR\previous" "$INSTDIR\app"
    ${EndIf}
  failed:
    SetOutPath "$INSTDIR"
    RMDir /r "$INSTDIR\incoming"
    MessageBox MB_ICONSTOP "$(InstallFailed)" /SD IDOK
    SetErrorLevel 1
    Quit
  done:
SectionEnd

Function un.onInit
  SetShellVarContext current
  StrCmp "$INSTDIR" "${PACK_ROOT}" 0 stop
  IfFileExists "$INSTDIR\app\PackPanel.exe" 0 stop
  !insertmacro AcquireSetupLock
  Return
  stop:
    Abort
FunctionEnd

Section "Uninstall"
  SetDetailsPrint none
  ; AutoCloseWindow only covers the installer. Without this the last page never opens.
  SetAutoClose true
  Push "$INSTDIR\app\PackPanel.exe"
  Call un.WaitClosed
  Pop $0
  ${If} $0 == 1
    SetErrorLevel 1
    Quit
  ${EndIf}
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR\app"
  ReadRegStr $0 HKCU "${SETTINGS_KEY}" "Shortcut"
  ${If} $0 != ""
    Delete "$SMPROGRAMS\$0.lnk"
    Delete "$DESKTOP\$0.lnk"
  ${EndIf}
  Delete "$SMPROGRAMS\PackPanel\${PACK_SLUG}.lnk"
  RMDir "$SMPROGRAMS\PackPanel"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  DeleteRegKey HKCU "${SETTINGS_KEY}"
  Delete "$INSTDIR\PackPanelStart.exe"
  Delete "$INSTDIR\launcher.ico"
  Delete "$INSTDIR\upgrade.pending"
  Delete "$INSTDIR\upgrade.failed"
  Delete "$INSTDIR\upgrade-helper.log"
  RMDir /r "$INSTDIR\upgrade-cache"
  RMDir /r "$INSTDIR\previous"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
