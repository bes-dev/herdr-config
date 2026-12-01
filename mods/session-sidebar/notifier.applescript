-- The notification helper: a tiny app, so that macOS shows the notification under its
-- own name and icon and starts it again when the notification is clicked.
-- Run with a pending post-* file beside it (title, subtitle, body, a shell command:
-- one per line) it shows that notification and keeps the command; run without one,
-- which is what a click does, it runs the command kept last (go to that chat).
on run
	set here to do shell script "dirname " & quoted form of POSIX path of (path to me)
	set pending to do shell script "ls " & quoted form of here & "/post-* 2>/dev/null | head -1"
	if pending is "" then
		try
			do shell script "sh " & quoted form of (here & "/target")
		end try
		return
	end if
	set fields to paragraphs of (do shell script "cat " & quoted form of pending & "; rm " & quoted form of pending)
	do shell script "printf '%s\\n' " & quoted form of (item 4 of fields) & " > " & quoted form of (here & "/target")
	display notification (item 3 of fields) with title (item 1 of fields) subtitle (item 2 of fields)
	delay 1
end run
