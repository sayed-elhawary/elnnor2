!macro customInit

    ; Close old application before installation
    DetailPrint "Checking for running AlNourCharity..."

    nsExec::ExecToLog 'taskkill.exe /F /T /IM AlNourCharity.exe'

    ; Get taskkill exit code
    Pop $0

    ; Wait for application to exit
    Sleep 1500

    DetailPrint "Application shutdown check completed."

!macroend