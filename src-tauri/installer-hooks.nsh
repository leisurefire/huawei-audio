!macro NSIS_HOOK_POSTINSTALL
  ${If} $NoShortcutMode = 1
    DetailPrint "Notifications unavailable without Start menu identity."
  ${Else}
  !if "${STARTMENUFOLDER}" != ""
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --register-notifications "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"' $0
  !else
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --register-notifications "$SMPROGRAMS\${PRODUCTNAME}.lnk"' $0
  !endif
  ${If} $0 != 0
    DetailPrint "Notification registration failed; application remains usable."
  ${EndIf}
  ${EndIf}
!macroend
!macro NSIS_HOOK_PREUNINSTALL
  ; The template checks this after the hook. Check first so Cancel does not
  ; remove notification registration while leaving the application installed.
  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --unregister-notifications' $0
  ${If} $0 != 0
    DetailPrint "Notification cleanup failed; registration may remain."
  ${EndIf}
  ; Preserve the preference during an update, and only remove this install's entry.
  ${If} $UpdateMode <> 1
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "dev.leisure.huawei-audio"
    ${If} $0 == '"$INSTDIR\${MAINBINARYNAME}.exe" --autostart'
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "dev.leisure.huawei-audio"
    ${EndIf}
  ${EndIf}
!macroend
