Unicode true
!include "MUI2.nsh"

!ifndef APP_VERSION
  !define APP_VERSION "0.4.8"
!endif
!ifndef APP_SOURCE_DIR
  !define APP_SOURCE_DIR "..\..\releases\${APP_VERSION}\MuseLoom-win32-x64"
!endif
!ifndef APP_OUTPUT
  !define APP_OUTPUT "..\..\releases\${APP_VERSION}\MuseLoom-Setup-${APP_VERSION}.exe"
!endif

!define APPNAME "织灵 MuseLoom"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MuseLoom"

Name "${APPNAME}"
OutFile "${APP_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\MuseLoom"
InstallDirRegKey HKCU "${UNINSTALL_KEY}" "InstallLocation"
RequestExecutionLevel user
SetOverwrite on
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Section "Install"
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM MuseLoom.exe /T'
  Sleep 300

  SetOutPath "$INSTDIR"
  File /r "${APP_SOURCE_DIR}/*.*"

  CreateShortcut "$DESKTOP\MuseLoom.lnk" "$INSTDIR\MuseLoom.exe"
  CreateDirectory "$SMPROGRAMS\MuseLoom"
  CreateShortcut "$SMPROGRAMS\MuseLoom\MuseLoom.lnk" "$INSTDIR\MuseLoom.exe"
  CreateShortcut "$SMPROGRAMS\MuseLoom\卸载 MuseLoom.lnk" "$INSTDIR\Uninstall.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "MuseLoom"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\MuseLoom.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM MuseLoom.exe /T'
  Sleep 300
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\MuseLoom.lnk"
  RMDir /r "$SMPROGRAMS\MuseLoom"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
SectionEnd
