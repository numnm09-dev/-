# Secure Exam Mode — Implementation Notes

## Implemented in this package
- Room challenge mode suppresses speech synthesis and hides question audio/lesson controls.
- While a room attempt is active, the lesson and dictionary list views are blocked.
- The question screen has no in-app exit button; navigation away through app controls is treated as a violation.
- Copy and context-menu events are blocked; copy/cut keyboard shortcuts are treated as a violation.
- Browser Back is intercepted and treated as a violation.
- `beforeunload` requests the browser's leave-page confirmation. An unfinished attempt is recorded locally and is treated as disqualified when the player returns.
- A disqualified attempt is scored as zero locally and is not offered for retry in the same room on the same browser profile.
- Wrong answers do not reveal the correct answer during a room exam.
- The non-room study and lesson flow remains available.

## Important limitations
This is client-side deterrence, not tamper-proof anti-cheat. A player can modify JavaScript, Local Storage, Firebase requests, or use another device. `beforeunload` is not guaranteed on every browser/platform. A copy event can be detected when the browser emits it, but external capture methods cannot be detected reliably.

The current package has no Cloud Functions/backend. The current Firebase player rule allows each authenticated player to write their own player record, including points within a numeric range. Therefore a malicious player can still forge their score. For production-grade exams, move exam creation, question selection, answer validation, scoring, attempt status, and disqualification decisions to a trusted server/Cloud Function; deny clients direct writes to final points.

## Firebase rules note
`newData.numChildren()` was removed because it is unsupported in the deployed Realtime Database rules environment and caused the save error. The revised validation still checks all required fields and ranges, but it does not claim to reject every additional field.

## Manual smoke test
1. Connect two browsers/devices to the same room.
2. Start a challenge on each device and confirm the audio controls are absent.
3. Confirm lesson and dictionary navigation is blocked while an attempt is active.
4. Try copying question text; the attempt should end with zero.
5. Try browser Back or the in-app navigation; the attempt should end with zero.
6. Reload during an unfinished attempt, reconnect to the same room, and start the challenge; the previous attempt should be scored zero and cannot be restarted.
7. Finish normally and verify live points update on both devices.
8. Disconnect from the room / finish and verify lessons and pronunciation work again.

`index.html` and `styles.css` were not included in the supplied ZIP, so a full browser integration test against the exact page shell could not be run from this package alone.
