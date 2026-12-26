# Disertakan electron-builder ke installer (build.nsis.include di package.json).
# electron-updater selalu memasang diam-diam (/S), sehingga layar kosong selama
# pemasangan dan aplikasi tampak crash. Khusus --updated, jendela ditampilkan.
# Pemasangan manual tidak berubah.

!macro customInit
  ${if} ${isUpdated}
    SetSilent normal
  ${endIf}
!macroend

# Lewati pilihan "untuk siapa": pakai mode instalasi yang sudah ada.
!macro customInstallMode
  ${if} ${isUpdated}
    ${if} $hasPerMachineInstallation == "1"
      StrCpy $isForceMachineInstall "1"
    ${else}
      StrCpy $isForceCurrentInstall "1"
    ${endIf}
  ${endIf}
!macroend

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW showUpdateProgress

  Function showUpdateProgress
    ${if} ${isUpdated}
      SendMessage $HWNDPARENT ${WM_SETTEXT} 0 "STR:Pembaruan DEN POS"
      !insertmacro MUI_HEADER_TEXT "Memperbarui DEN POS..." "Mohon tunggu dan jangan matikan komputer. Jendela ini tertutup sendiri."
      # Bar berjalan terus (marquee): bar persentase bisa diam lama dan tampak macet.
      FindWindow $0 "#32770" "" $HWNDPARENT
      GetDlgItem $0 $0 1004
      ${NSD_AddStyle} $0 0x08 # PBS_MARQUEE
      SendMessage $0 ${PBM_SETMARQUEE} 1 30
      BringToFront
    ${endIf}
  FunctionEnd
!macroend

# Tutup tanpa halaman "Selesai". Aplikasi dibuka lagi hanya bila diminta (--force-run).
!macro customInstall
  ${if} ${isUpdated}
    ${if} ${isForceRun}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "--updated"
    ${endIf}
    !insertmacro quitSuccess
  ${endIf}
!macroend

# Kebijakan Privasi: tampil sekali per versi kebijakan, saat pasang pertama maupun
# pembaruan otomatis. Naikkan PRIVACY_VERSION bila isi kebijakan berubah.
!define PRIVACY_VERSION "1"
# Bukan di bawah Software\${APP_GUID}: uninstaller menghapusnya di setiap pembaruan.
!define PRIVACY_KEY "Software\DEN POS"

!macro customWelcomePage
  !define MUI_PAGE_CUSTOMFUNCTION_PRE privacyPre
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW privacyShow
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE privacyAccept
  !define MUI_CUSTOMFUNCTION_ABORT privacyDecline
  !define MUI_PAGE_HEADER_TEXT "Kebijakan Privasi"
  !define MUI_PAGE_HEADER_SUBTEXT "Baca dulu sebelum memasang DEN POS ${VERSION}."
  !define MUI_LICENSEPAGE_TEXT_TOP "Geser ke bawah untuk membaca seluruh isinya."
  !define MUI_LICENSEPAGE_TEXT_BOTTOM "Tekan Setuju untuk melanjutkan. Bila Anda menekan Tolak, pemasangan atau pembaruan dibatalkan."
  !define MUI_LICENSEPAGE_BUTTON "Setuju"
  !insertmacro MUI_PAGE_LICENSE "${PROJECT_DIR}\electron\kebijakan-privasi.txt"

  Function privacyPre
    # Proses kedua (izin administrator) hanya berjalan setelah halaman ini disetujui.
    ${if} ${UAC_IsInnerInstance}
      Abort
    ${endIf}
    ReadRegStr $0 HKCU "${PRIVACY_KEY}" "PrivacyAccepted"
    ${if} $0 == "${PRIVACY_VERSION}"
      Abort
    ${endIf}
  FunctionEnd

  Function privacyShow
    GetDlgItem $0 $HWNDPARENT 2
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Tolak"
    BringToFront
  FunctionEnd

  Function privacyAccept
    WriteRegStr HKCU "${PRIVACY_KEY}" "PrivacyAccepted" "${PRIVACY_VERSION}"
    GetDlgItem $0 $HWNDPARENT 2
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^CancelBtn)"
  FunctionEnd

  # Ditolak setelah "Restart & Pasang": buka lagi versi lama yang masih utuh.
  Function privacyDecline
    ${if} ${isUpdated}
    ${andIf} ${isForceRun}
      ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" ""
    ${endIf}
  FunctionEnd
!macroend
