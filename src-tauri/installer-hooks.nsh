!macro NSIS_HOOK_POSTINSTALL
  ${If} $NoShortcutMode = 1
    DetailPrint "Notifications unavailable without Start menu identity."
  ${Else}
  ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --register-notifications "$SMPROGRAMS\${PRODUCTNAME}.lnk"' $0
  ${If} $0 != 0
    DetailPrint "Notification registration failed; application remains usable."
  ${EndIf}
  ${EndIf}
!macroend
!macro NSIS_HOOK_PREUNINSTALL
  ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --unregister-notifications' $0
  ${If} $0 != 0
    DetailPrint "Notification cleanup failed; registration may remain."
  ${EndIf}
!macroend
