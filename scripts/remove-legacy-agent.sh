#!/bin/bash
# macOS, LearnLock v1 only: removes the old background LaunchAgent (com.learnlock.agent).
# v2 starts at login through the installed app instead. Your progress is migrated automatically.
launchctl bootout "gui/$(id -u)/com.learnlock.agent" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.learnlock.agent.plist"
echo "Old LearnLock agent removed."
