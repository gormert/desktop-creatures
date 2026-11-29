Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\user\desktop-creatures"
WshShell.Run """C:\Users\user\desktop-creatures\node_modules\electron\dist\electron.exe"" .", 0, False