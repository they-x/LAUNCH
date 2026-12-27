; The program behind the shortcuts. It finishes or undoes an interrupted update, then opens the launcher.
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SilentInstall silent
Name "${PACK_TITLE}"
Icon "launcher.ico"
OutFile "PackPanelStart.exe"
VIProductVersion "${PACK_VERSION}.0"
VIAddVersionKey "ProductName" "${PACK_TITLE}"
VIAddVersionKey "FileDescription" "${PACK_TITLE}"
VIAddVersionKey "FileVersion" "${PACK_VERSION}"
VIAddVersionKey "LegalCopyright" "LAUNCH"

!include "LogicLib.nsh"

Section
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "Local\PackPanel-Setup-${PACK_ID}") p .r0 ?e'
  Pop $1
  ${If} $0 == 0
  ${OrIf} $1 == 183
    Quit
  ${EndIf}

  StrCpy $2 "$EXEDIR"
  ${If} ${FileExists} "$2\upgrade.pending"
  ${AndIf} ${FileExists} "$2\previous\PackPanel.exe"
    ${If} ${FileExists} "$2\app\PackPanel.exe"
      ClearErrors
      FileOpen $0 "$2\app\PackPanel.exe" a
      IfErrors start
      FileClose $0
    ${EndIf}
    RMDir /r "$2\app"
    ClearErrors
    Rename "$2\previous" "$2\app"
    IfErrors start
    Delete "$2\upgrade.pending"
  ${EndIf}
  start:
  ${If} ${FileExists} "$2\app\PackPanel.exe"
  ${AndIfNot} ${FileExists} "$2\previous\PackPanel.exe"
    Delete "$2\upgrade.pending"
  ${EndIf}
  ${If} ${FileExists} "$2\app\PackPanel.exe"
    SetOutPath "$2\app"
    Exec '"$2\app\PackPanel.exe"'
  ${ElseIf} ${FileExists} "$2\previous\PackPanel.exe"
    SetOutPath "$2\previous"
    Exec '"$2\previous\PackPanel.exe"'
  ${EndIf}
  Quit
SectionEnd
